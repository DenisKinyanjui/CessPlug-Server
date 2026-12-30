const DEFAULT_SITE_URL = 'https://cessplug.netlify.app';
const DEFAULT_SITE_DESCRIPTION =
  'Shop top deals on smartphones, laptops, and home appliances at CessPlug. Fast delivery and great prices every day.';

const escapeHtml = (value) =>
  String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const truncateDescription = (value) => {
  const description = String(value || DEFAULT_SITE_DESCRIPTION)
    .replace(/\s+/g, ' ')
    .trim();

  return description.length > 200
    ? `${description.slice(0, 197).trimEnd()}...`
    : description;
};

const getSiteUrl = () => {
  const siteUrl = new URL(process.env.PUBLIC_SITE_URL || DEFAULT_SITE_URL);
  if (siteUrl.protocol !== 'https:' && siteUrl.protocol !== 'http:') {
    throw new Error('PUBLIC_SITE_URL must use HTTP or HTTPS');
  }
  siteUrl.protocol = 'https:';
  return siteUrl.href.replace(/\/+$/, '');
};

const getAbsoluteImageUrl = (image, siteUrl, backendUrl) => {
  const fallback = new URL('/images/logo.png', siteUrl).href;

  if (!image || typeof image !== 'string') {
    return fallback;
  }

  try {
    const imageUrl = new URL(image, backendUrl);
    if (imageUrl.protocol !== 'http:' && imageUrl.protocol !== 'https:') {
      return fallback;
    }
    imageUrl.protocol = 'https:';
    return imageUrl.href;
  } catch {
    return fallback;
  }
};

const renderMetadataPage = ({
  title,
  description,
  image,
  url,
  type = 'website',
  price,
  socialTitle = title,
  socialDescription = description,
}) => {
  const safeTitle = escapeHtml(title);
  const safeSocialTitle = escapeHtml(socialTitle);
  const safeDescription = escapeHtml(truncateDescription(description));
  const safeSocialDescription = escapeHtml(
    socialDescription === '' ? '' : truncateDescription(socialDescription)
  );
  const safeImage = escapeHtml(image);
  const safeUrl = escapeHtml(url);
  const priceMetadata =
    Number.isFinite(price) && price >= 0
      ? `<meta property="og:price:amount" content="${escapeHtml(price)}" />
    <meta property="og:price:currency" content="KES" />`
      : '';

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${safeTitle}</title>
    <meta name="description" content="${safeDescription}" />
    <link rel="canonical" href="${safeUrl}" />
    <meta property="og:type" content="${escapeHtml(type)}" />
    <meta property="og:title" content="${safeSocialTitle}" />
    <meta property="og:description" content="${safeSocialDescription}" />
    <meta property="og:image" content="${safeImage}" />
    <meta property="og:url" content="${safeUrl}" />
    <meta property="og:site_name" content="CessPlug" />
    ${priceMetadata}
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${safeSocialTitle}" />
    <meta name="twitter:description" content="${safeSocialDescription}" />
    <meta name="twitter:image" content="${safeImage}" />
  </head>
  <body><div id="root"></div></body>
</html>`;
};

module.exports = {
  DEFAULT_SITE_DESCRIPTION,
  escapeHtml,
  getAbsoluteImageUrl,
  getSiteUrl,
  renderMetadataPage,
  truncateDescription,
};
