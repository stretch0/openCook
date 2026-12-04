/** The site's pages, for the sitemap and llms.txt. */
export const pages = [
  {
    path: '/',
    title: 'openCook',
    about: 'What openCook is, what it does and how to try it',
  },
  { path: '/features/', title: 'Features', about: 'Every feature in detail' },
  {
    path: '/self-hosting/',
    title: 'Self-hosting',
    about:
      'Install with Docker, HTTPS, Raspberry Pi, Fly.io, upgrades and backups',
  },
  {
    path: '/ai-assistant/',
    title: 'AI assistant',
    about: 'Connect Claude, ChatGPT or any MCP client',
  },
  {
    path: '/fediverse/',
    title: 'Fediverse',
    about: 'Following cooks across servers, and Mastodon',
  },
  { path: '/faq/', title: 'FAQ', about: 'Questions and answers' },
] as const;
