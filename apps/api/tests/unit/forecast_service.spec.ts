import { test } from '@japa/runner'
import {
  DEFAULT_ANNUAL_INFLATION_RATE,
  inflationFactor,
  resolveInflationRate,
} from '#services/forecast_service'

test.group('ForecastService helpers', () => {
  test('falls back to the default rate when no usable value is configured', ({ assert }) => {
    assert.equal(resolveInflationRate(undefined), DEFAULT_ANNUAL_INFLATION_RATE)
    assert.equal(resolveInflationRate(null), DEFAULT_ANNUAL_INFLATION_RATE)
    assert.equal(resolveInflationRate(-0.01), DEFAULT_ANNUAL_INFLATION_RATE)
    assert.equal(resolveInflationRate(Number.NaN), DEFAULT_ANNUAL_INFLATION_RATE)
    assert.equal(resolveInflationRate(Number.POSITIVE_INFINITY), DEFAULT_ANNUAL_INFLATION_RATE)
  })

  test('keeps a configured zero or positive rate', ({ assert }) => {
    assert.equal(resolveInflationRate(0), 0)
    assert.equal(resolveInflationRate(0.045), 0.045)
  })

  test('compounds inflation from one month to a full year', ({ assert }) => {
    assert.equal(inflationFactor(0, 5), 1)
    assert.equal(inflationFactor(0.12, 11), 1.12)
    assert.closeTo(inflationFactor(0.12, 0), 1.12 ** (1 / 12), 1e-12)
  })
})
