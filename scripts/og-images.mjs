// Draws the link-preview cards in apps/web/public. Run after changing them:
//   node scripts/og-images.mjs
// The app card shows the logo; the invite card a shopping basket, so a
// household invite doesn't look like a link to the app.
import { readFileSync } from 'node:fs';
import sharp from 'sharp';

const out = 'apps/web/public';
const green = '#3e6b4e';
const cream = '#f5f0e6';
const logo = readFileSync(`${out}/favicon.svg`, 'utf8')
  .replace(/^<svg[^>]*>/, '')
  .replace(/<\/svg>\s*$/, '');

// 1200 × 630, with the picture in the middle square: chat apps crop to it.
const card = (body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">${body}</svg>`;

const app = card(
  `<rect width="1200" height="630" fill="${green}"/>
   <g transform="translate(375 90) scale(7.03)">${logo}</g>`,
);

const invite = card(
  `<rect width="1200" height="630" fill="${cream}"/>
   <rect x="375" y="90" width="450" height="450" rx="96" fill="${green}"/>
   <g transform="translate(420 135) scale(15)" fill="none" stroke="${cream}"
      stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
     <path d="M3 4h2l2.4 11.2a1 1 0 001 .8h9.2a1 1 0 001-.8L20 8H6"/>
     <circle cx="9" cy="20" r="0.9" fill="${cream}"/>
     <circle cx="17" cy="20" r="0.9" fill="${cream}"/>
   </g>
   <circle cx="790" cy="125" r="62" fill="#c9e2b0"/>
   <path d="M790 95v60M760 125h60" stroke="${green}" stroke-width="14" stroke-linecap="round"/>`,
);

await sharp(Buffer.from(app)).png().toFile(`${out}/og-app.png`);
await sharp(Buffer.from(invite)).png().toFile(`${out}/og-invite.png`);
console.log('Wrote og-app.png and og-invite.png');
