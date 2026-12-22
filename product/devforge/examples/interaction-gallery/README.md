# Offline interaction gallery

This is a standalone, host-neutral preview of the current interaction catalog:
tooltips, DidYouKnow factoids, KnowledgeDrops and guided-event examples. It uses
the same plain-text renderer and catalog as DevForge. These are sample surfaces;
the gallery does not control an IDE or execute the scripted actions.

From the repository root, with development dependencies already installed:

```
node examples/interaction-gallery/build.mjs
node examples/interaction-gallery/verify.mjs
```

The build outputs `work/interaction-gallery/` and
`work/devforge-interaction-gallery.zip`. Extract the ZIP and open `index.html`
locally in a modern browser. It contains the compiled JavaScript, CSS, HTML and
license notices, with no CDN, runtime imports or remote resources. The build
fails on external bundle imports or remote resource references and sets a
restrictive browser content security policy. It does not install or alter IDEs.

Building requires Node.js and the project dependencies; the resulting gallery
does not require Node.js, npm or a network connection to run. The ZIP is a
standalone demo, not a VSIX, a packaged Theia IDE or an A2UI wire implementation.
To establish actual offline installation of an IDE plugin, package its bridge,
host extension, binaries and assets separately, then test installation and use
with networking disabled in a clean environment.
