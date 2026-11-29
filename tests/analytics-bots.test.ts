// @vitest-environment jsdom
// People in in-app browsers (LinkedIn, WhatsApp, Instagram, Facebook) must be tracked; crawlers, link-preview fetchers
// and automated browsers must not. Checked against both our own filter and PostHog's built-in one.
import posthog from "posthog-js";
import { describe, expect, it, vi } from "vitest";
import { isBot } from "../lib/analytics";

const PEOPLE: Record<string, string> = {
  "LinkedIn app, iPhone": "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [LinkedInApp]/9.30.1234",
  "LinkedIn app, Android": "Mozilla/5.0 (Linux; Android 14; Pixel 7 Build/AP2A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.6778.135 Mobile Safari/537.36 [LinkedInApp]/4.1.1000",
  "WhatsApp, Android": "Mozilla/5.0 (Linux; Android 14; SM-S918B Build/UP1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.6778.135 Mobile Safari/537.36 WA4A/2.24.25.78",
  "WhatsApp, iPhone": "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 WAiOS/24.24.79",
  "Instagram, iPhone":
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 357.0.0.25.101 (iPhone15,3; iOS 18_1; en_IN; en-IN; scale=3.00; 1290x2796; 653427434)",
  "Facebook, iPhone": "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22B83 [FBAN/FBIOS;FBAV/490.0.0.38.107;FBBV/663354224;FBDV/iPhone15,3;FBMD/iPhone;FBSN/iOS;FBSV/18.1;FBSS/3;FBCR/;FBID/phone;FBLC/en_GB;FBOP/5]",
  "Samsung Internet": "Mozilla/5.0 (Linux; Android 14; SAMSUNG SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36",
  "Cubot phone (has 'bot' in its name)": "Mozilla/5.0 (Linux; Android 12; CUBOT KINGKONG 7 Build/SP1A) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.6778.135 Mobile Safari/537.36",
  "Desktop Chrome": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
};

const BOTS: Record<string, string> = {
  Googlebot: "Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X Build/MMB29P) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.6778.135 Mobile Safari/537.36 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
  Bingbot: "Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)",
  "LinkedIn link preview": "LinkedInBot/1.0 (compatible; Mozilla/5.0; Apache-HttpClient +http://www.linkedin.com)",
  "WhatsApp link preview": "WhatsApp/2.23.20.0 A",
  "Facebook link preview": "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)",
  "AdsBot": "AdsBot-Google (+http://www.google.com/adsbot.html)",
  "Headless Chrome": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/131.0.0.0 Safari/537.36",
  Lighthouse: "Mozilla/5.0 (Linux; Android 11; moto g power (2022)) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36 Chrome-Lighthouse",
  GPTBot: "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GPTBot/1.2; +https://openai.com/gptbot)",
};

describe("our bot filter", () => {
  it.each(Object.entries(PEOPLE))("tracks %s", (_name, ua) => expect(isBot(ua)).toBe(false));
  it.each(Object.entries(BOTS))("skips %s", (_name, ua) => expect(isBot(ua)).toBe(true));
  it("skips automated browsers that announce themselves (navigator.webdriver)", () => expect(isBot(PEOPLE["Desktop Chrome"], true)).toBe(true));
});

describe("PostHog's own filter agrees", () => {
  // PostHog drops events from user agents on its blocklist. Make sure none of the in-app browsers is on it.
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}")));
  posthog.init("phc_test", { api_host: "http://localhost/kc-relay", autocapture: false, capture_pageview: false, disable_session_recording: true, advanced_disable_flags: true });
  const isBlocked = (ua: string) => {
    Object.defineProperty(window.navigator, "userAgent", { value: ua, configurable: true });
    return (posthog as unknown as { _is_bot: () => boolean })._is_bot();
  };
  it.each(Object.entries(PEOPLE).filter(([n]) => !n.startsWith("Cubot")))("does not block %s", (_name, ua) => expect(isBlocked(ua)).toBe(false));
  // WhatsApp's link-preview fetcher isn't on PostHog's list; ours catches it (and it doesn't run JavaScript anyway).
  it.each(Object.entries(BOTS).filter(([n]) => n !== "WhatsApp link preview"))("blocks %s", (_name, ua) => expect(isBlocked(ua)).toBe(true));
});
