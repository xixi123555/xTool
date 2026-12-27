"""
chat-server 的用户鉴权。

浏览器请求走账号中心 BFF 的服务端会话 Cookie：把 Cookie 原样交给 xTool Server 的
/api/auth/me 校验（会话只存在它的内存里），拿到 Keycloak sub 后再查本地资料镜像。
MCP 客户端没有 Cookie，继续使用 Authorization: Bearer <mcp_key>。
旧的自签 JWT 已随用户系统切换废弃。
"""
from __future__ import annotations

import asyncio
import hashlib
import json
import urllib.request
from typing import Any, Optional

import aiomysql
from fastapi import HTTPException, Request
from app.core.settings import settings
from app.schemas.chat import ChatUser
from app.db.session import get_pool


async def _fetch_user_by_id(user_id: str) -> Optional[ChatUser]:
    pool = await get_pool()
    async with pool.acquire() as conn:
        async with conn.cursor(aiomysql.DictCursor) as cur:
            await cur.execute(
                "SELECT id, username, email, avatar, user_type FROM users WHERE id = %s",
                (user_id,),
            )
            row = await cur.fetchone()
            return ChatUser(**row) if row else None


async def _fetch_user_by_mcp_key(token: str) -> Optional[ChatUser]:
    key_hash = hashlib.sha256(token.encode("utf-8")).hexdigest()
    pool = await get_pool()
    async with pool.acquire() as conn:
        async with conn.cursor(aiomysql.DictCursor) as cur:
            await cur.execute(
                """
                SELECT u.id, u.username, u.email, u.avatar, u.user_type
                FROM mcp_keys k
                INNER JOIN users u ON u.id = k.user_id
                WHERE k.key_hash = %s
                LIMIT 1
                """,
                (key_hash,),
            )
            row = await cur.fetchone()
            return ChatUser(**row) if row else None


def _request_bff_user(cookie_header: str) -> Optional[dict[str, Any]]:
    """同步请求 xTool BFF 的当前用户接口；由调用方放进线程池执行。"""
    request = urllib.request.Request(
        settings.auth_me_url,
        headers={"Cookie": cookie_header, "Accept": "application/json"},
    )
    try:
        with urllib.request.urlopen(request, timeout=3) as response:
            payload = json.loads(response.read().decode("utf-8"))
    except Exception:
        # BFF 不可达或返回非 JSON 时按未登录处理，由调用方给出 401
        return None
    user = payload.get("user") if isinstance(payload, dict) else None
    if isinstance(user, dict) and isinstance(user.get("id"), str):
        return user
    return None


async def _fetch_user_by_cookie(cookie_header: Optional[str]) -> Optional[ChatUser]:
    if not cookie_header or "xtool_sid=" not in cookie_header:
        return None
    payload = await asyncio.to_thread(_request_bff_user, cookie_header)
    if not payload:
        return None
    return await _fetch_user_by_id(payload["id"])


async def authenticate_bearer(request: Request) -> ChatUser:
    authorization = request.headers.get("authorization")
    if authorization and authorization.startswith("Bearer "):
        token = authorization.replace("Bearer ", "").strip()
        if token:
            mcp_user = await _fetch_user_by_mcp_key(token)
            if mcp_user:
                return mcp_user

    user = await _fetch_user_by_cookie(request.headers.get("cookie"))
    if user:
        return user
    raise HTTPException(status_code=401, detail="需要登录")


async def require_member_bearer(request: Request) -> ChatUser:
    """知识库、智能体编排等仅对正式账号开放；路人绕过前端直接请求也拿不到数据。"""
    user = await authenticate_bearer(request)
    if user.user_type == "guest":
        raise HTTPException(status_code=403, detail="路人身份不能使用这个功能")
    return user


async def authenticate_cookie(cookie_header: str) -> Optional[ChatUser]:
    """socket.io 握手用：从 HTTP_COOKIE 请求头验证 BFF 会话。"""
    return await _fetch_user_by_cookie(cookie_header)
