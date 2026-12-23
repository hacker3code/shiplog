import axios from 'axios'

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:5000/api',
  timeout: 12000,
  headers: { 'Content-Type': 'application/json' },
})

const dataOf = async (request) => (await request).data

export const apiClient = {
  health: () => dataOf(api.get('/health')),
  overview: (params) => dataOf(api.get('/overview', { params })),
  dashboard: (params) => dataOf(api.get('/overview', { params })),
  list: (resource, params) => dataOf(api.get(`/${resource}`, { params })),
  activities: (params) => dataOf(api.get('/activities', { params })),
  similarIncidents: (id) => dataOf(api.get(`/incidents/${id}/similar`)),
  create: (resource, payload) => dataOf(api.post(`/${resource}`, payload)),
  update: (resource, id, payload) => dataOf(api.patch(`/${resource}/${id}`, payload)),
  remove: (resource, id) => dataOf(api.delete(`/${resource}/${id}`)),
}

export function apiErrorMessage(error) {
  if (error.response?.data?.message) return error.response.data.message
  if (error.response?.data?.errors?.length) return error.response.data.errors.join('. ')
  if (error.code === 'ECONNABORTED') return 'The API request timed out. Check that the backend and database are running.'
  return 'Could not reach the Shiplog API. Start the backend and verify the MongoDB connection.'
}
