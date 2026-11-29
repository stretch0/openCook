import sharp from 'sharp';
import { get, json, send, setup, signUp } from './test-utils.js';

const photo = {
  id: 1640777,
  width: 3000,
  height: 2000,
  url: 'https://www.pexels.com/photo/curry-1640777/',
  photographer: 'Jane Cook',
  photographer_url: 'https://www.pexels.com/@jane',
  avg_color: '#7A5A3A',
  alt: 'A bowl of curry',
  src: {
    medium: 'https://images.pexels.com/photos/1640777/medium.jpeg',
    large: 'https://images.pexels.com/photos/1640777/large.jpeg',
    large2x: 'https://images.pexels.com/photos/1640777/large2x.jpeg',
  },
};

function fakePexels() {
  const calls: { url: string; auth: string | null }[] = [];
  const fetchImpl = (async (
    input: string | URL | Request,
    init?: RequestInit,
  ) => {
    const url = String(input);
    calls.push({
      url,
      auth: new Headers(init?.headers).get('authorization'),
    });
    if (url.startsWith('https://api.pexels.com/v1/search')) {
      return Response.json({ photos: [photo], next_page: 'x' });
    }
    if (url === 'https://api.pexels.com/v1/photos/1640777') {
      return Response.json(photo);
    }
    if (url === 'https://api.pexels.com/v1/photos/404') {
      return new Response('{}', { status: 404 });
    }
    if (url === photo.src.large2x) {
      const png = await sharp({
        create: { width: 40, height: 30, channels: 3, background: '#a33' },
      })
        .png()
        .toBuffer();
      return new Response(new Uint8Array(png), {
        headers: { 'content-type': 'image/png' },
      });
    }
    return new Response('nope', { status: 500 });
  }) as typeof fetch;
  return { fetchImpl, calls };
}

describe('photo search', () => {
  it('is off without a Pexels key', async () => {
    const { app } = setup();
    const { cookie } = await signUp(app, 'cook@example.com');
    expect((await json(await get(app, '/api/instance'))).photoSearch).toBe(
      false,
    );
    const res = await get(app, '/api/photos/search?q=curry', cookie);
    expect(res.status).toBe(404);
  });

  it('searches, keeps a copy with the credit, and sets it on a recipe', async () => {
    const pexels = fakePexels();
    const { app } = setup(
      { PEXELS_API_KEY: 'test-key', ALLOW_PRIVATE_IMPORTS: 'true' },
      { photoFetch: pexels.fetchImpl },
    );
    const { cookie } = await signUp(app, 'cook@example.com');
    expect((await json(await get(app, '/api/instance'))).photoSearch).toBe(
      true,
    );

    // Signed out: no searching on someone else's key.
    expect((await get(app, '/api/photos/search?q=curry')).status).toBe(401);

    const found = await json(
      await get(app, '/api/photos/search?q=chickpea%20curry', cookie),
    );
    expect(found).toMatchObject({
      provider: 'pexels',
      hasMore: true,
      photos: [
        {
          id: '1640777',
          thumbUrl: photo.src.medium,
          photographer: 'Jane Cook',
          alt: 'A bowl of curry',
        },
      ],
    });
    expect(pexels.calls[0].url).toContain('query=chickpea+curry');
    expect(pexels.calls[0].auth).toBe('test-key');

    const used = await send(app, cookie, 'POST', '/api/photos/use', {
      provider: 'pexels',
      id: '1640777',
    });
    expect(used.status).toBe(201);
    const image = (await used.json()) as Record<string, any>;
    expect(image.credit).toEqual({
      name: 'Jane Cook',
      url: 'https://www.pexels.com/@jane',
      sourceUrl: photo.url,
    });

    const created = await json(
      await send(app, cookie, 'POST', '/api/recipes', {
        title: 'Chickpea curry',
      }),
    );
    const res = await send(
      app,
      cookie,
      'PUT',
      `/api/recipes/${created.id}/image`,
      { imageId: image.id },
    );
    expect(res.status).toBe(200);
    const recipe = (await res.json()) as Record<string, any>;
    expect(recipe.imageUrl).toBe(image.url);
    expect(recipe.imageCredit.name).toBe('Jane Cook');
    expect(recipe.revision).toBe(2);

    const removed = await json(
      await send(app, cookie, 'PUT', `/api/recipes/${created.id}/image`, {
        imageId: null,
      }),
    );
    expect(removed.imageUrl).toBeNull();
    expect(removed.imageCredit).toBeNull();
  });

  it('only takes Pexels ids, and reports a missing photo', async () => {
    const pexels = fakePexels();
    const { app } = setup(
      { PEXELS_API_KEY: 'test-key', ALLOW_PRIVATE_IMPORTS: 'true' },
      { photoFetch: pexels.fetchImpl },
    );
    const { cookie } = await signUp(app, 'cook@example.com');
    const bad = await send(app, cookie, 'POST', '/api/photos/use', {
      provider: 'pexels',
      id: '../../search?q=x',
    });
    expect(bad.status).toBe(400);
    const gone = await send(app, cookie, 'POST', '/api/photos/use', {
      provider: 'pexels',
      id: '404',
    });
    expect(gone.status).toBe(404);
  });

  it("won't set a photo on someone else's recipe", async () => {
    const { app } = setup();
    const a = await signUp(app, 'a@example.com');
    const b = await signUp(app, 'b@example.com');
    const recipe = await json(
      await send(app, a.cookie, 'POST', '/api/recipes', { title: 'Soup' }),
    );
    const res = await send(
      app,
      b.cookie,
      'PUT',
      `/api/recipes/${recipe.id}/image`,
      { imageId: null },
    );
    expect([403, 404]).toContain(res.status);
  });
});
