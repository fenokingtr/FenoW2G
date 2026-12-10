declare module 'express-useragent' {
  export interface ParsedUserAgent {
    browser: string;
    version: string;
    os: string;
    platform: string;
    isMobile: boolean;
    isDesktop: boolean;
    isTablet: boolean;
  }
  export function parse(source: string): ParsedUserAgent;
  const useragent: {
    parse: typeof parse;
  };
  export default useragent;
}
