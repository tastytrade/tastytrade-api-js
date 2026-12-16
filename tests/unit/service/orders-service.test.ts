import { jest } from '@jest/globals'
import nock from 'nock'
import TastytradeHttpClient from '../../../lib/services/tastytrade-http-client'
import OrderService, { withDefaultOrderSearchStart } from '../../../lib/services/orders-service'

const BaseUrl = 'https://fakeurl.org'

function createService(targetApiVersion?: string) {
  const client = new TastytradeHttpClient({
    baseUrl: BaseUrl,
    clientSecret: 'fakeClientSecret',
    refreshToken: 'fakeRefreshToken',
    oauthScopes: ['read'],
    targetApiVersion
  })
  client.accessToken.updateFromTokenResponse({ data: { access_token: 'validtoken', expires_in: 3600 } })
  return new OrderService(client)
}

function page(ids: number[], totalPages: number) {
  return { data: { items: ids.map(id => ({ id })) }, pagination: { 'total-pages': totalPages } }
}

afterEach(() => {
  nock.cleanAll()
  jest.useRealTimers()
})

describe('withDefaultOrderSearchStart', () => {
  beforeEach(() => {
    jest.useFakeTimers({ now: new Date('2027-03-15T12:00:00Z') })
  })

  it('adds a start-date 30 days back when no start is given', () => {
    expect(withDefaultOrderSearchStart({ status: ['Filled'] })).toEqual({ status: ['Filled'], 'start-date': '2027-02-13' })
  })

  it('counts back from end-date or end-at', () => {
    expect(withDefaultOrderSearchStart({ endDate: '2027-01-31' })['start-date']).toEqual('2027-01-01')
    expect(withDefaultOrderSearchStart({ 'end-at': '2027-01-31T15:00:00Z' })['start-date']).toEqual('2027-01-01')
  })

  it('keeps a caller start-date or start-at, camelCase or dashed', () => {
    expect(withDefaultOrderSearchStart({ startDate: '2020-01-01' })).toEqual({ 'start-date': '2020-01-01' })
    expect(withDefaultOrderSearchStart({ 'start-at': '2020-01-01T00:00:00Z' })).toEqual({ 'start-at': '2020-01-01T00:00:00Z' })
  })
})

describe('OrderService', () => {
  it('sends Accept-Version 20261012 and a default start-date on order searches', async () => {
    const scope = nock(BaseUrl, { reqheaders: { 'Accept-Version': '20261012' } })
      .get('/accounts/5WT0001/orders')
      .query(q => typeof q['start-date'] === 'string')
      .reply(200, page([1], 1))

    expect(await createService().getOrders('5WT0001')).toEqual([{ id: 1 }])
    scope.done()
  })

  it('lets a client targetApiVersion override the order-api version', async () => {
    const scope = nock(BaseUrl, { reqheaders: { 'Accept-Version': '20270101' } })
      .get('/customers/me/orders')
      .query(true)
      .reply(200, page([1], 1))

    await createService('20270101').getCustomerOrders('me')
    scope.done()
  })

  it('reads every page of customer live orders and drops repeats', async () => {
    const scope = nock(BaseUrl, { reqheaders: { 'Accept-Version': '20261012' } })
      .get('/customers/me/orders/live').query({ 'per-page': '200', 'page-offset': '0' }).reply(200, page([1, 2], 2))
      .get('/customers/me/orders/live').query({ 'per-page': '200', 'page-offset': '1' }).reply(200, page([2, 3], 2))

    expect(await createService().getLiveOrdersForCustomer('me')).toEqual([{ id: 1 }, { id: 2 }, { id: 3 }])
    scope.done()
  })

  it('reads one page of account live orders when there is no pagination block', async () => {
    const scope = nock(BaseUrl)
      .get('/accounts/5WT0001/orders/live').query(true).reply(200, { data: { items: [{ id: 7 }] } })

    expect(await createService().getLiveOrders('5WT0001')).toEqual([{ id: 7 }])
    scope.done()
  })
})
