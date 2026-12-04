import {
  assistant,
  faqs,
  features,
  fediverse,
  install,
  product,
} from './content';
import { pages } from './pages';

/** llms.txt (https://llmstxt.org): a short map of the site for AI assistants. */
export function llmsTxt(site: URL) {
  const url = (p: string) => new URL(p, site).href;
  return `# openCook

> ${product.summary}

- Licence: ${product.licence} (free and open source)
- Install: one Docker image, \`${product.image}\` (amd64, arm64), with SQLite built in
- Try it: ${product.demo} (a demo that resets every night)
- Source: ${product.repo}
- Status: ${product.status}

## Pages

${pages.map((p) => `- [${p.title}](${url(p.path)}): ${p.about}`).join('\n')}

## Features

${features.map((f) => `- ${f.title}: ${f.short}`).join('\n')}

## Optional

- [Everything on this site as one text file](${url('/llms-full.txt')})
- [MCP tools reference](${assistant.docs})
- [Fly.io guide](${install.flyGuide})
`;
}

/** The whole site as plain Markdown, for assistants that want all of it. */
export function llmsFullTxt(site: URL) {
  const url = (p: string) => new URL(p, site).href;
  return `# openCook: ${product.tagline}

${product.summary}

Website: ${url('/')}
Source code: ${product.repo}
Demo: ${product.demo}
Licence: ${product.licence}
Status: ${product.status}

## Features

${features
  .map(
    (f) =>
      `### ${f.title}\n\n${f.short}\n\n${f.detail.map((d) => `- ${d}`).join('\n')}`,
  )
  .join('\n\n')}

## Self-hosting

Requirements:

${install.requirements.map((r) => `- ${r}`).join('\n')}

${install.steps
  .map(
    (s, i) =>
      `${i + 1}. ${s.name}. ${s.text}${s.code ? `\n\n\`\`\`bash\n${s.code}\n\`\`\`` : ''}`,
  )
  .join('\n\n')}

${install.fly} Guide: ${install.flyGuide}

Upgrade (back up first):

\`\`\`bash
${install.upgrade}
\`\`\`

Back up (the data folder and .env hold everything):

\`\`\`bash
${install.backup}
\`\`\`

## AI assistant (MCP)

openCook has a Model Context Protocol server at https://your-server/mcp. Example requests:

${assistant.examples.map((e) => `- "${e}"`).join('\n')}

Connecting:

${assistant.clients.map((c) => `- ${c.name}: ${c.how}`).join('\n')}

Permissions:

${assistant.permissions.map(([a, w]) => `- ${a}: ${w}`).join('\n')}

Security:

${assistant.security.map((s) => `- ${s}`).join('\n')}

Every tool: ${assistant.docs}

## Fediverse (ActivityPub)

${fediverse.points.map((p) => `- ${p.title}: ${p.text}`).join('\n')}

## Questions and answers

${faqs.map((f) => `### ${f.q}\n\n${f.a}`).join('\n\n')}
`;
}
