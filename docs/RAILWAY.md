# Running openCook on Railway

[Railway](https://railway.com) runs openCook from its Docker image, with a volume for the database and photos. It costs a few dollars a month for a household.

## Deploying

Press **Deploy on Railway** in the [README](../README.md), or open the openCook template on Railway. Railway asks for nothing: it makes the secret and the address for you. When it's running, open the address it gives you and create the first account, which becomes the admin.

To use your own domain, add it to the service in Railway (Settings → Networking), then set `ORIGIN` to `https://` plus that domain. Passkeys only work on the address in `ORIGIN`.

Other settings are in [.env.example](../.env.example); add them as variables on the service.

**Upgrading:** the template follows the `latest` image. Redeploy the service to get the newest version; database changes are applied when it starts. Back up first (below).

**Backups:** the volume holds everything. Use Railway's volume backups, or download your recipes from Settings. [Backups](../README.md#backups) in the README explains what's in the data folder.

## Publishing the template (maintainers)

The template is published from the maintainer's Railway account, which receives Railway's template kickback. To make or update it:

1. In Railway, create a project and add a service from the Docker image `ghcr.io/stretch0/opencook:latest`.
2. Attach a volume to the service, mounted at `/data`.
3. Generate a Railway domain for the service (Settings → Networking).
4. Add these variables:

   | Variable             | Value                                |
   | -------------------- | ------------------------------------ |
   | `BETTER_AUTH_SECRET` | `${{secret(48)}}`                    |
   | `ORIGIN`             | `https://${{RAILWAY_PUBLIC_DOMAIN}}` |
   | `TRUST_PROXY`        | `true`                               |
   | `PORT`               | `3000`                               |

5. Set the health check path to `/api/health`.
6. Turn the project into a template (project settings → Generate template), give it the name "openCook", the description from the README's first line, and publish it.
7. Railway shows the template's deploy link, `https://railway.com/deploy/<code>`. Put it in the README's **Deploy on Railway** button, with `?referralCode=<your code>` if you have one.
