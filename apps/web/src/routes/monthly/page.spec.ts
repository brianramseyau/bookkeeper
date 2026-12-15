import { describe, expect, it } from 'vitest'
import { isRedirect } from '@sveltejs/kit'
import { load } from './+page'

function redirectFor(url: string) {
  try {
    load({ url: new URL(url) })
  } catch (error) {
    if (!isRedirect(error)) throw error
    return error
  }
  throw new Error('Expected the legacy Monthly route to redirect')
}

describe('legacy /monthly redirect', () => {
  it('redirects /monthly to the default Monthly screen', () => {
    expect(redirectFor('http://localhost/monthly')).toMatchObject({
      status: 308,
      location: '/',
    })
  })

  it('preserves the selected month query string', () => {
    expect(redirectFor('http://localhost/monthly?year=2025&month=11')).toMatchObject({
      status: 308,
      location: '/?year=2025&month=11',
    })
  })
})
