import type { ArticleData } from './types'

// Where an article sits in its series: the parts in reading order, its own
// place among them, and its neighbours. The series intro (`index.md`, whose
// slug ends in `index`) frames the series on the index page and is not a
// numbered part.
export type SeriesPlace = {
  // The intro's title, or the `series:` name when there is no intro.
  title: string
  parts: ArticleData[]
  // This article's position in `parts`; -1 for the intro itself.
  index: number
  prev: ArticleData | null
  next: ArticleData | null
}

export function isSeriesIntro(a: ArticleData): boolean {
  return /(^|-)index$/.test(a.slug)
}

export function seriesPlace(article: ArticleData, all: ArticleData[]): SeriesPlace | null {
  if (!article.series) return null
  const members = all
    .filter((a) => a.series === article.series)
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
  const intro = members.find(isSeriesIntro) ?? null
  const parts = members.filter((a) => a !== intro)
  const index = parts.findIndex((a) => a.slug === article.slug)
  return {
    title: intro?.title ?? article.series,
    parts,
    index,
    prev: index > 0 ? parts[index - 1] : null,
    // From the intro, "next" is the first part.
    next: index < parts.length - 1 ? parts[index + 1] : null,
  }
}

// A frontmatter `thumbnail:` is written like an image in the prose
// (`media/thumbs/name.png`, a file under public/): resolve it against the
// site base so it works at any route depth and under a Pages subpath.
export function thumbnailUrl(thumbnail: string): string {
  return /^(https?:)?\/\//.test(thumbnail) || thumbnail.startsWith('/')
    ? thumbnail
    : `${import.meta.env.BASE_URL}${thumbnail}`
}
