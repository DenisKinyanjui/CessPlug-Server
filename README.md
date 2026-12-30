# CessPlug-Server
Scalable e-commerce backend for CessPlug using Node.js, Express, and MongoDB. Supports product, user, and order management with JWT auth, role-based access, secure API routes, image uploads, and integrated cart &amp; checkout logic. Built for performance and easy integration with the frontend.

## Product sharing metadata

The customer Netlify site's `public/_redirects` sends `/`, `/product/*`, and
`/products` requests to the `/share` routes in this server. Social crawlers
receive server-rendered Open Graph and Twitter metadata; regular browsers
receive the deployed frontend's `index.html` shell and continue using React
Router at the original URL. API routes are unchanged.

Configure these backend environment variables in production:

- `PUBLIC_SITE_URL`: public HTTPS frontend origin, for example
  `https://cessplug.netlify.app`. Used for canonical and product URLs.
- `BACKEND_BASE_URL`: public HTTPS backend origin, for example
  `https://cessplug-server.onrender.com`. Used to make relative uploaded-image
  paths absolute. Existing absolute Cloudinary image URLs are preserved.

The frontend shell is fetched from `${PUBLIC_SITE_URL}/index.html`, so this URL
must point to the deployed Netlify site. The default social image is the
frontend's public `/images/logo.png`. Node.js 18 or later is required for the
server's built-in `fetch` used to retrieve that shell.
