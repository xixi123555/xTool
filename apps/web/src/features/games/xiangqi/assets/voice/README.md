# 中国象棋棋局语音

这些 mp3 由在线语音模型预合成，按需随对局播报，不依赖运行时外网或密钥。

- 语音：Microsoft Edge TTS（`zh-CN-YunjianNeural`，体育解说风格的云健男声）
- 合成参数：`rate=+10%`、`pitch=+3Hz`
- 处理：裁剪首尾静音、75 Hz 高通、响度归一化到约 -15 LUFS，24 kHz 单声道 64 kbps MP3
- 文案与分组：`apps/web/src/features/games/xiangqi/voiceCues.ts`

为了让模型读准象棋术语，送去合成的文本里用同音字写了「虫炮」（重炮，chóng pào）、
「双驹错」「打死驹」（双车错、打死车，车读 jū）；界面文字仍然是「重炮」「雙車錯」「打死車」。
「重炮」的第二句写成「双重炮」，让 TTS 按 chóng 读「重」。
