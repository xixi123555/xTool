import { useEffect } from 'react';
import { BrowserRouter } from 'react-router-dom';

import { AppRouter } from './app/router';
import { ThemeEffect } from './app/ThemeEffect';
import { useAuthStore } from './shared/store/auth';
import { FeedbackHost } from './shared/ui/FeedbackHost';

export function App() {
  useEffect(() => {
    void useAuthStore.getState().loadSession();
  }, []);

  return (
    <BrowserRouter>
      <ThemeEffect />
      <AppRouter />
      <FeedbackHost />
    </BrowserRouter>
  );
}
