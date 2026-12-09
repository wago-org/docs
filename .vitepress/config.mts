import { defineConfig } from 'vitepress'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { docsVersions } from './versions'
import { publishedCanaryPath, scopeVersionedHtmlLinks, versionDirectory } from '../scripts/version-routing.mjs'

const origin = 'https://docs.wago.sh'
const tagline = 'A wonderfully quick, compact, and extensible WebAssembly runtime for Go'
const socialImage = 'https://wago.sh/assets/og-card.png?v=3'
const sourceRoot = fileURLToPath(new URL('..', import.meta.url))
const canaryBase = docsVersions.find(({ label, group }) => label === 'canary' && group === 'channel')?.base
if (!canaryBase) throw new Error('versions.json must publish canary documentation at a non-root base')

function rewriteCanaryRoute(relativePath: string) {
  return publishedCanaryPath(docsVersions, relativePath)
}

function routeFor(relativePath: string) {
  const withoutExtension = relativePath.replace(/\.md$/, '')
  if (withoutExtension === 'index') return '/'
  return withoutExtension.endsWith('/index')
    ? `/${withoutExtension.slice(0, -'index'.length)}`
    : `/${withoutExtension}`
}

function markdownRouteFor(relativePath: string) {
  return `/raw/${relativePath}`
}

function sidebarFor(base: string) {
  const link = (path: string) => `${base}${path}` || '/'
  const pageExists = (path: string) => {
    const route = `${base}${path}` || '/'
    const publishedSource = route.endsWith('/') ? `${route}index.md` : `${route}.md`
    const source = base === canaryBase
      ? publishedSource.slice(canaryBase.length)
      : publishedSource
    return existsSync(join(sourceRoot, source.replace(/^\//, '')))
  }
  const available = (items: { text: string; path: string }[]) =>
    items
      .filter(({ path }) => pageExists(path))
      .map(({ text, path }) => ({ text, link: link(path) }))
  const section = (
    text: string,
    overview: string,
    children: { text: string; path: string }[]
  ) => {
    if (!pageExists(overview)) return null
    const items = available(children)
    if (items.length === 0) return { text, link: link(overview) }
    return {
      text,
      collapsed: true,
      items: [{ text: 'Overview', link: link(overview) }, ...items]
    }
  }

  return [
    {
      text: 'Introduction',
      items: available([
        { text: 'Overview', path: '/' },
        { text: 'Getting started', path: '/getting-started' },
        { text: 'Using plugins', path: '/using-plugins' }
      ])
    },
    {
      text: 'CLI',
      items: available([
        { text: 'Overview', path: '/guides/cli' },
        { text: 'Configuration and versions', path: '/guides/cli/configuration' },
        { text: 'Run and inspect modules', path: '/guides/cli/running-modules' },
        { text: 'Standalone executables', path: '/guides/cli/standalone' },
        { text: 'Profiling', path: '/guides/cli/profiling' }
      ])
    },
    {
      text: 'EMBED',
      items: available([
        { text: 'Run WebAssembly from Go', path: '/guides/embed/runtime-and-modules' },
        { text: 'Calls and state', path: '/guides/embed/calls-and-state' },
        { text: 'Host functions', path: '/guides/embed/host-functions' },
        { text: 'Guest memory', path: '/guides/embed/guest-memory' },
        { text: 'Limits and cancellation', path: '/guides/embed/limits-and-policy' },
        { text: 'Concurrency and shutdown', path: '/guides/embed/services-and-concurrency' },
        { text: 'Precompiled artifacts', path: '/guides/embed/artifacts' }
      ])
    },
    {
      text: 'PLUGINS',
      items: [
        section('Use plugins', '/guides/plugins', [
          { text: 'Add a plugin', path: '/guides/plugins/install-and-scope' },
          { text: 'Review the install', path: '/guides/plugins/grants-and-lockfiles' },
          { text: 'Run and maintain', path: '/guides/plugins/update-and-rebuild' },
          { text: 'Plugin FAQ', path: '/guides/plugins/faq' }
        ]),
        section('Author plugins', '/guides/plugin-authoring', [
          { text: 'Write your first plugin', path: '/guides/plugins/authoring/first-plugin' },
          { text: 'Definitions and providers', path: '/guides/plugins/authoring/definitions-and-providers' },
          { text: 'Host imports', path: '/guides/plugins/authoring/host-imports' },
          { text: 'Guest languages', path: '/guides/plugins/authoring/guest-languages' },
          { text: 'Lifecycle and hooks', path: '/guides/plugins/authoring/lifecycle-and-hooks' },
          { text: 'Configuration', path: '/guides/plugins/authoring/configuration' },
          { text: 'Contracts and dependencies', path: '/guides/plugins/authoring/contracts' },
          { text: 'Custom instructions', path: '/guides/plugins/authoring/custom-instructions' },
          { text: 'Custom types', path: '/guides/plugins/authoring/custom-types' },
          { text: 'Testing', path: '/guides/plugins/authoring/testing' },
          { text: 'Publish a plugin', path: '/guides/plugins/publish' }
        ])
      ].filter((item) => item !== null)
    },
    {
      text: 'WASI & COMPONENTS',
      items: available([
        { text: 'Basic WASI commands', path: '/guides/wasi' },
        { text: 'Component Model', path: '/guides/components' },
        { text: 'WASI previews and proposals', path: '/guides/wasi/proposals' },
        { text: 'Filesystem, clocks, and random', path: '/guides/wasi/filesystem-and-cli' },
        { text: 'HTTP and sockets', path: '/guides/wasi/http-and-sockets' },
        { text: 'Preview 3 and async', path: '/guides/wasi/preview3-async' },
        { text: 'Core WebAssembly proposals', path: '/guides/proposals' }
      ])
    },
    {
      text: 'Reference',
      items: [
        section('Configuration', '/reference/configuration', [
          { text: 'Scopes and settings', path: '/reference/configuration/scopes-and-settings' },
          { text: 'Project manifest', path: '/reference/configuration/project-manifest' },
          { text: 'Automation and Go', path: '/reference/configuration/automation-and-go' }
        ]),
        section('Troubleshooting', '/troubleshooting', [
          { text: 'Installation and runtimes', path: '/troubleshooting/installation-and-runtimes' },
          { text: 'Modules and calls', path: '/troubleshooting/modules-and-calls' },
          { text: 'Plugins and builds', path: '/troubleshooting/plugins-and-builds' },
          { text: 'Go API and memory', path: '/troubleshooting/go-api-and-memory' }
        ])
      ].filter((item) => item !== null)
    },
    ...(base === canaryBase
      ? [
          {
            text: 'Authoring',
            items: [{ text: 'Documentation components', link: '/components' }]
          }
        ]
      : [])
  ].filter(({ items }) => items.length > 0)
}

export default defineConfig({
  lang: 'en-US',
  title: 'Wago',
  description: 'Documentation for Wago',
  rewrites: rewriteCanaryRoute,
  srcExclude: ['README.md', 'demos/**', '.docs-snapshots/**', '.docs-sync-*/**', 'public/**/*.md'],
  cleanUrls: true,
  lastUpdated: true,
  appearance: true,
  sitemap: {
    hostname: origin,
    transformItems: (items) => [
      ...items,
      { url: '/', changefreq: 'weekly', priority: 1 },
      { url: '/llms.txt', changefreq: 'weekly', priority: 0.7 },
      { url: '/llms-full.txt', changefreq: 'weekly', priority: 0.6 },
      { url: '/data/docs.json', changefreq: 'weekly', priority: 0.5 }
    ]
  },
  markdown: {
    languageAlias: {
      wat: 'wasm'
    }
  },
  head: [
    ['meta', { name: 'theme-color', content: '#0b0a10' }],
    [
      'script',
      {},
      `(function(){try{var query=window.matchMedia('(prefers-color-scheme: dark)');var system=query.matches?'dark':'light';var key='wagoDocsSystemTheme';var previous=localStorage.getItem(key);if(previous&&previous!==system)localStorage.removeItem('vitepress-theme-appearance');localStorage.setItem(key,system);var meta=document.querySelector('meta[name="theme-color"]');if(meta)meta.setAttribute('content',system==='dark'?'#0b0a10':'#fbfbfd')}catch(_){}})()`
    ],
    ['link', { rel: 'preconnect', href: 'https://fonts.googleapis.com' }],
    ['link', { rel: 'preconnect', href: 'https://fonts.gstatic.com', crossorigin: '' }],
    [
      'link',
      {
        rel: 'stylesheet',
        href: 'https://fonts.googleapis.com/css2?family=Outfit:wght@400;500;600;700;800;900&family=JetBrains+Mono:wght@400;500;700&display=swap'
      }
    ],
    ['link', { rel: 'icon', type: 'image/svg+xml', href: '/brand/favicon.svg' }],
    ['link', { rel: 'apple-touch-icon', href: '/brand/apple-touch-icon-180.png' }],
    ['link', { rel: 'alternate', type: 'text/plain', href: '/llms.txt', title: 'Wago documentation for language models' }],
    ['link', { rel: 'alternate', type: 'application/json', href: '/data/docs.json', title: 'Structured Wago documentation index' }]
  ],

  transformPageData(pageData) {
    const route = routeFor(pageData.relativePath)
    const canonicalUrl = new URL(route, origin).href
    const markdownUrl = new URL(markdownRouteFor(pageData.relativePath), origin).href
    const pageTitle = pageData.title || 'Wago documentation'
    const title = pageTitle === 'Wago documentation' ? pageTitle : `${pageTitle} | Wago documentation`
    const description =
      pageData.frontmatter.description ||
      `${pageTitle} for Wago. ${tagline}`
    const dateModified = pageData.lastUpdated
      ? new Date(pageData.lastUpdated).toISOString()
      : undefined
    const structuredData = {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'WebSite',
          '@id': `${origin}/#website`,
          url: `${origin}/`,
          name: 'Wago documentation',
          description: tagline,
          publisher: { '@id': `${origin}/#organization` }
        },
        {
          '@type': 'Organization',
          '@id': `${origin}/#organization`,
          name: 'Wago',
          url: 'https://wago.sh/',
          logo: `${origin}/brand/icon-512.png`,
          sameAs: ['https://github.com/wago-org/wago']
        },
        {
          '@type': 'TechArticle',
          '@id': `${canonicalUrl}#article`,
          headline: pageTitle,
          description,
          url: canonicalUrl,
          mainEntityOfPage: canonicalUrl,
          isPartOf: { '@id': `${origin}/#website` },
          author: { '@id': `${origin}/#organization` },
          publisher: { '@id': `${origin}/#organization` },
          ...(dateModified ? { dateModified } : {})
        }
      ]
    }

    pageData.description = description
    pageData.frontmatter.head = [
      ...(pageData.frontmatter.head || []),
      ['link', { rel: 'canonical', href: canonicalUrl }],
      ['link', { rel: 'alternate', type: 'text/markdown', href: markdownUrl, title: `${pageTitle} as Markdown` }],
      ['meta', { name: 'robots', content: 'index, follow, max-image-preview:large, max-snippet:-1' }],
      ['meta', { property: 'og:site_name', content: 'Wago documentation' }],
      ['meta', { property: 'og:type', content: 'article' }],
      ['meta', { property: 'og:title', content: title }],
      ['meta', { property: 'og:description', content: description }],
      ['meta', { property: 'og:url', content: canonicalUrl }],
      ['meta', { property: 'og:image', content: socialImage }],
      ['meta', { name: 'twitter:card', content: 'summary_large_image' }],
      ['meta', { name: 'twitter:title', content: title }],
      ['meta', { name: 'twitter:description', content: description }],
      ['meta', { name: 'twitter:image', content: socialImage }],
      ['script', { type: 'application/ld+json' }, JSON.stringify(structuredData).replace(/</g, '\\u003c')]
    ]
  },

  transformHtml(code, _id, context) {
    const relativePath = context.pageData.relativePath
    const version = docsVersions.find(({ base }) => {
      const directory = versionDirectory(base)
      return relativePath === `${directory}/index.md` || relativePath.startsWith(`${directory}/`)
    })
    return version ? scopeVersionedHtmlLinks(code, version.base) : code
  },

  themeConfig: {
    // The logo goes to wago.sh on all three sites, like the main site's.
    logoLink: { link: 'https://wago.sh/', target: '_self' },
    logo: {
      src: '/brand/icon-512.png',
      alt: 'wago'
    },
    // The navbar shows only the logo tile; the site name lives in the
    // "docs ▾" menu beside it.
    siteTitle: false,
    search: {
      provider: 'local',
      options: {
        detailedView: true,
        translations: {
          button: {
            buttonText: 'Search every page…',
            buttonAriaLabel: 'Search all Wago documentation'
          },
          modal: {
            noResultsText: 'No matching documentation found'
          }
        },
        miniSearch: {
          searchOptions: {
            fuzzy: 0.3,
            maxFuzzy: 3,
            prefix: true,
            boost: { title: 8, titles: 5, text: 2 },
            weights: { fuzzy: 0.7, prefix: 0.9 }
          }
        }
      }
    },
    nav: [
      {
        text: 'GitHub',
        link: 'https://github.com/wago-org/wago',
        target: '_blank',
        rel: 'noopener'
      }
    ],
    sidebar: Object.fromEntries(
      [...docsVersions]
        .reverse()
        .map((version) => [version.base || '/', sidebarFor(version.base)])
    ),
    footer: {
      message: 'Released under the Apache 2.0 License.',
      copyright: 'Copyright © Wago contributors'
    }
  }
})
