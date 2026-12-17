import { redirect } from '@sveltejs/kit'

/**
 * Monthly is now the app's default screen at `/`. Keep the old `/monthly`
 * links (bookmarks, shared URLs) working, preserving `?year=&month=`.
 */
export function load({ url }: { url: URL }) {
  throw redirect(308, `/${url.search}`)
}
