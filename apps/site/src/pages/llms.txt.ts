import type { APIRoute } from 'astro';
import { llmsTxt } from '../llms';

export const GET: APIRoute = ({ site }) =>
  new Response(llmsTxt(site as URL), {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
