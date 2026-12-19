# shankulpatel.github.io

Static site for GitHub Pages. No framework and no packages to install.

1. Edit the text in `content/site.json` (profile, publications, projects, posts).
2. Run `python build.py`. This rewrites the HTML pages, so don't edit those by hand.
3. Preview with `python -m http.server`, then commit and push to `main`.

- New photo: save a `.webp` in `assets/img/` and add its width and height to `content/image-sizes.json`.
- Styles are in `assets/css/site.css`. Behaviour is in `assets/js/`.
- Empty fields such as a project's `description` or a paper's `pdf` stay hidden until filled in.
