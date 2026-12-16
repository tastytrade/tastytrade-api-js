import _ from 'lodash'
import extractResponseData from "../utils/response-util.js";
import { recursiveDasherizeKeys } from "../utils/json-util.js";
import TastytradeHttpClient from "./tastytrade-http-client.js";

// order-api removes version 20250813 on or after 2027-04-12. Any Accept-Version from 20250813 to 20261011 then gets a 406,
// and on 20261012 an order search with no start-date or start-at gets a 400. A targetApiVersion set on the client still wins.
export const OrderApiVersion = '20261012'
const OrderApiHeaders = { 'Accept-Version': OrderApiVersion }

// Order searches without a start date search this many days back from end-date/end-at, or from now
export const DefaultOrderSearchDays = 30
const DayMs = 24 * 60 * 60 * 1000

// order-api's largest per-page on /orders/live
const LiveOrdersPerPage = 200

export function withDefaultOrderSearchStart(queryParams: object = {}): Record<string, any> {
    const params: Record<string, any> = recursiveDasherizeKeys(queryParams)
    if (!_.isNil(params['start-date']) || !_.isNil(params['start-at'])) {
        return params
    }
    const end = new Date(params['end-at'] ?? params['end-date'] ?? Date.now())
    const anchor = Number.isNaN(end.getTime()) ? Date.now() : Math.min(end.getTime(), Date.now())
    params['start-date'] = new Date(anchor - DefaultOrderSearchDays * DayMs).toISOString().slice(0, 10)
    return params
}

export default class OrderService {
    constructor(private httpClient: TastytradeHttpClient) {
    }

    //Orders: Allows an API client to view, filter, create, cancel and replace orders.
    async postReconfirmOrder(accountNumber: string, orderId: number){
        //Reconfirm an order
        const reconfirmOrder = await this.httpClient.postData(`/accounts/${accountNumber}/orders/${orderId}/reconfirm`, {}, OrderApiHeaders)
        return extractResponseData(reconfirmOrder)
    }

    async replacementOrderDryRun(accountNumber: string, orderId: number, replacementOrder: object){
        //Runs through preflights for cancel-replace and edit without routing
        const replacementOrderDryRun = await this.httpClient.postData(`/accounts/${accountNumber}/orders/${orderId}/dry-run`, replacementOrder, OrderApiHeaders)
        return extractResponseData(replacementOrderDryRun)
    }

    async getOrder(accountNumber: string, orderId: number){
        //Returns an order based on the orderId
        const order = await this.httpClient.getData(`/accounts/${accountNumber}/orders/${orderId}`, OrderApiHeaders, {})
        return extractResponseData(order)
    }

    async cancelOrder(accountNumber: string, orderId: number){
        //Requests order cancellation
        const order = await this.httpClient.deleteData(`/accounts/${accountNumber}/orders/${orderId}`, OrderApiHeaders)
        return extractResponseData(order)
    }

    async cancelComplexOrder(accountNumber: string, orderId: number){
        //Requests order cancellation
        const order = await this.httpClient.deleteData(`/accounts/${accountNumber}/complex-orders/${orderId}`, OrderApiHeaders)
        return extractResponseData(order)
    }

    async replaceOrder(accountNumber: string, orderId: number, replacementOrder : object){
        //Replaces a live order with a new one. Subsequent fills of the original order will abort the replacement.
        const order = await this.httpClient.putData(`/accounts/${accountNumber}/orders/${orderId}`, replacementOrder , OrderApiHeaders)
        return extractResponseData(order)
    }

    async editOrder(accountNumber: string, orderId: number, order : object){
        //Edit price and execution properties of a live order by replacement. Subsequent fills of the original order will abort the replacement.
        const orderResponse = await this.httpClient.patchData(`/accounts/${accountNumber}/orders/${orderId}`, order , OrderApiHeaders)
        return extractResponseData(orderResponse)
    }

    async getLiveOrders(accountNumber: string){
        //Returns every order created or updated today, reading every page
        return this.getAllPages(`/accounts/${accountNumber}/orders/live`)
    }

    async getOrders(accountNumber: string, queryParams = {}){
        //Returns a paginated list of the customer's orders (as identified by the provided authentication token) based on sort param. If no sort is passed in, it defaults to descending order.
        const orders = await this.httpClient.getData(`/accounts/${accountNumber}/orders`, OrderApiHeaders, withDefaultOrderSearchStart(queryParams))
        return extractResponseData(orders)
    }

    async createOrder(accountNumber: string, order: object){
        //Accepts a json document containing parameters to create an order for the client.
        const orderResponse = await this.httpClient.postData(`/accounts/${accountNumber}/orders`, order , OrderApiHeaders)
        return extractResponseData(orderResponse)
    }

    async createComplexOrder(accountNumber: string, order: object){
        //Accepts a json document containing parameters to create an order for the client.
        const orderResponse = await this.httpClient.postData(`/accounts/${accountNumber}/complex-orders`, order , OrderApiHeaders)
        return extractResponseData(orderResponse)
    }

    async postOrderDryRun(accountNumber: string, order: object){
        //Accepts a json document containing parameters to create an order and then runs the prefights without placing the order.
        const orderDryRun = await this.httpClient.postData(`/accounts/${accountNumber}/orders/dry-run`, order , OrderApiHeaders)
        return extractResponseData(orderDryRun)
    }

    async getLiveOrdersForCustomer(customerId: string){
        //Returns every order created or updated today, reading every page
        return this.getAllPages(`/customers/${customerId}/orders/live`)
    }

    async getCustomerOrders(customerId: string, queryParams = {}){
        //Returns a paginated list of the customer's orders (as identified by the provided authentication token) based on sort param. If no sort is passed in, it defaults to descending order.
        const customerOrders = await this.httpClient.getData(`/customers/${customerId}/orders`, OrderApiHeaders, withDefaultOrderSearchStart(queryParams))
        return extractResponseData(customerOrders)
    }

    private async getAllPages(url: string){
        const orders: any[] = []
        // ponytail: an order created between page reads can shift one row onto the next page; dedupe by id covers the repeat
        for (let pageOffset = 0, totalPages = 1; pageOffset < totalPages; pageOffset++) {
            const response = await this.httpClient.getData(url, OrderApiHeaders, { 'per-page': LiveOrdersPerPage, 'page-offset': pageOffset })
            orders.push(...extractResponseData(response))
            totalPages = _.get(response, ['data', 'pagination', 'total-pages'], 1)
        }
        return _.uniqBy(orders, 'id')
    }
}
