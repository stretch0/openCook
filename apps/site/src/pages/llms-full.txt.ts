import type { APIRoute } from 'astro';
import { llmsFullTxt } from '../llms';

export const GET: APIRoute = ({ site }) =>
  new Response(llmsFullTxt(site as URL), {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
