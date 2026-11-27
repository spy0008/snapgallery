
import { Hono } from 'hono'
import type { AppEnv } from '../types/env'
import { createAdminSupabase } from '../lib/supabase'

const health = new Hono<AppEnv>()

health.get('/', async (c) => {
  return c.json({
    success: true,
    message: 'SnapGallery API is running',
    timestamp: new Date().toISOString(),
  })
})

health.get('/database', async (c) => {
  try {
    const supabase = createAdminSupabase(c.env)

    const { error } = await supabase
      .from('profiles')
      .select('id')
      .limit(1)

    if (error) {
      throw error
    }

    return c.json({
      success: true,
      database: 'connected',
    })
  } catch (error) {
    console.error('Database health check failed:', error)

    return c.json({
      success: false,
      database: 'disconnected',
    }, 503)
  }
})

export default health
