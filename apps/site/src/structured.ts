import { faqs, features, install, product } from './content';

/** The app itself, for search engines and AI answers (schema.org). */
export function softwareApplication(site: URL) {
  return {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: product.name,
    description: product.summary,
    url: new URL('/', site).href,
    applicationCategory: 'LifestyleApplication',
    applicationSubCategory: 'Recipe manager',
    operatingSystem:
      'Linux, Docker (amd64, arm64); installs as a web app on iOS, Android and desktop',
    softwareRequirements: 'Docker',
    license: 'https://spdx.org/licenses/AGPL-3.0-or-later.html',
    isAccessibleForFree: true,
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
    downloadUrl: `https://${product.image}`,
    installUrl: new URL('/self-hosting/', site).href,
    featureList: features.map((f) => `${f.title}: ${f.short}`),
    keywords: product.keywords.join(', '),
    sameAs: [product.repo],
    author: {
      '@type': 'Person',
      name: product.author.name,
      url: product.author.url,
    },
  };
}

/** The source code, so the repository is tied to the app. */
export function sourceCode(site: URL) {
  return {
    '@context': 'https://schema.org',
    '@type': 'SoftwareSourceCode',
    name: 'openCook source code',
    codeRepository: product.repo,
    programmingLanguage: 'TypeScript',
    runtimePlatform: 'Node.js',
    license: 'https://spdx.org/licenses/AGPL-3.0-or-later.html',
    targetProduct: {
      '@type': 'SoftwareApplication',
      name: product.name,
      url: new URL('/', site).href,
    },
  };
}

export function faqPage() {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqs.map((f) => ({
      '@type': 'Question',
      name: f.q,
      acceptedAnswer: { '@type': 'Answer', text: f.a },
    })),
  };
}

export function howToInstall() {
  return {
    '@context': 'https://schema.org',
    '@type': 'HowTo',
    name: 'How to self-host openCook with Docker',
    description:
      'Install openCook, the self-hosted recipe manager, on your own server with Docker Compose.',
    totalTime: 'PT10M',
    tool: [{ '@type': 'HowToTool', name: 'Docker with Docker Compose' }],
    step: install.steps.map((s, i) => ({
      '@type': 'HowToStep',
      position: i + 1,
      name: s.name,
      text: s.code ? `${s.text}\n${s.code}` : s.text,
    })),
  };
}
