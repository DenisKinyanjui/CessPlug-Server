const express = require('express');
const Product = require('../models/Product');
const Category = require('../models/Category');
const {
  DEFAULT_SITE_DESCRIPTION,
  getAbsoluteImageUrl,
  getSiteUrl,
  renderMetadataPage,
} = require('../services/shareMetadata');

const router = express.Router();
const socialCrawlerPattern =
  /bot|crawler|spider|whatsapp|facebookexternalhit|twitterbot|linkedinbot|slackbot|telegrambot|discordbot|pinterest/i;

const isSocialCrawler = (req) =>
  socialCrawlerPattern.test(req.get('user-agent') || '');

const getBackendUrl = (req) =>
  (process.env.BACKEND_BASE_URL || `${req.protocol}://${req.get('host')}`)
    .replace(/\/+$/, '');

const sendAppShell = async (res, next) => {
  try {
    const siteUrl = getSiteUrl();
    const response = await fetch(`${siteUrl}/index.html`);

    if (!response.ok) {
      throw new Error(`Frontend shell request failed with status ${response.status}`);
    }

    const frontendCsp = response.headers.get('content-security-policy');
    if (frontendCsp) {
      res.set('Content-Security-Policy', frontendCsp);
    } else {
      res.removeHeader('Content-Security-Policy');
    }

    res
      .status(200)
      .type('html')
      .set('Cache-Control', 'no-store')
      .send(await response.text());
  } catch (error) {
    next(error);
  }
};

const sendMetadata = (res, status, metadata) =>
  res
    .status(status)
    .type('html')
    .set('Cache-Control', 'public, max-age=300')
    .send(renderMetadataPage(metadata));

router.get('/home', async (req, res, next) => {
  if (!isSocialCrawler(req)) {
    return sendAppShell(res, next);
  }

  const siteUrl = getSiteUrl();
  return sendMetadata(res, 200, {
    title: 'CessPlug - Smartphones, Laptops & Electronics',
    description: DEFAULT_SITE_DESCRIPTION,
    image: getAbsoluteImageUrl(null, siteUrl, getBackendUrl(req)),
    url: `${siteUrl}/`,
  });
});

router.get('/product/:slug', async (req, res, next) => {
  if (!isSocialCrawler(req)) {
    return sendAppShell(res, next);
  }

  try {
    const product = await Product.findOne({
      slug: req.params.slug,
      isActive: true,
    });
    const siteUrl = getSiteUrl();

    if (!product) {
      return sendMetadata(res, 404, {
        title: 'Product not found - CessPlug',
        description: 'This product is unavailable. Discover more products at CessPlug.',
        image: getAbsoluteImageUrl(null, siteUrl, getBackendUrl(req)),
        url: `${siteUrl}/product/${encodeURIComponent(req.params.slug)}`,
      });
    }

    return sendMetadata(res, 200, {
      title: `${product.name} - CessPlug`,
      socialTitle: product.name,
      description: product.description,
      socialDescription: '',
      image: getAbsoluteImageUrl(
        product.images && product.images[0],
        siteUrl,
        getBackendUrl(req)
      ),
      url: `${siteUrl}/product/${encodeURIComponent(product.slug)}`,
      type: 'product',
      price: product.price,
    });
  } catch (error) {
    console.error('Failed to generate product sharing metadata:', error);
    return next(error);
  }
});

router.get('/products', async (req, res, next) => {
  if (!isSocialCrawler(req)) {
    return sendAppShell(res, next);
  }

  const siteUrl = getSiteUrl();
  const categorySlug =
    typeof req.query.category === 'string' ? req.query.category : '';

  if (!categorySlug) {
    return sendMetadata(res, 200, {
      title: 'Shop Products - CessPlug',
      description: DEFAULT_SITE_DESCRIPTION,
      image: getAbsoluteImageUrl(null, siteUrl, getBackendUrl(req)),
      url: `${siteUrl}/products`,
    });
  }

  try {
    const category = await Category.findOne({
      slug: categorySlug,
      status: 'active',
    });

    if (!category) {
      return sendMetadata(res, 404, {
        title: 'Category not found - CessPlug',
        description: 'This category is unavailable. Discover more products at CessPlug.',
        image: getAbsoluteImageUrl(null, siteUrl, getBackendUrl(req)),
        url: `${siteUrl}/products?category=${encodeURIComponent(categorySlug)}`,
      });
    }

    return sendMetadata(res, 200, {
      title: `${category.name} - CessPlug`,
      description:
        category.description ||
        `Shop ${category.name} products at CessPlug. Find great deals and fast delivery.`,
      image: getAbsoluteImageUrl(category.image, siteUrl, getBackendUrl(req)),
      url: `${siteUrl}/products?category=${encodeURIComponent(category.slug)}`,
    });
  } catch (error) {
    console.error('Failed to generate category sharing metadata:', error);
    return next(error);
  }
});

module.exports = router;
