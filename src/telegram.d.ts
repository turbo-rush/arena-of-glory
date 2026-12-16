export {};
declare global {
  interface Window {
    Telegram?: {
      WebApp?: {
        initData: string;
        ready(): void;
        expand(): void;
        platform?: string;
        version?: string;
      };
    };
  }
}
