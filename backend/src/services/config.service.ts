import { query } from '../config/database';
import { logger } from '../utils/logger';
import { env } from '../config/env';

/**
 * ConfigService - Loads platform configuration from the database dynamically.
 * 
 * Configuration values are cached in memory and can be refreshed on demand.
 * Falls back to environment variables (env.ts) when database values are missing.
 */
class ConfigService {
  private static instance: ConfigService;
  private configCache: Map<string, string> = new Map();
  private initialized = false;

  private constructor() {}

  static getInstance(): ConfigService {
    if (!ConfigService.instance) {
      ConfigService.instance = new ConfigService();
    }
    return ConfigService.instance;
  }

  async initialize(): Promise<void> {
    await this.reloadConfig();
    this.initialized = true;
  }

  async reloadConfig(): Promise<void> {
    try {
      const result = await query<{ key: string; value: string }>(
        'SELECT key, value FROM platform_config'
      );
      
      this.configCache.clear();
      for (const row of result.rows) {
        this.configCache.set(row.key, row.value);
      }
      
      logger.info('Config loaded from database', {
        keys: Array.from(this.configCache.keys()),
        values: Object.fromEntries(this.configCache),
      });
    } catch (error) {
      logger.error('Failed to load config from database', { error: String(error) });
      // Keep existing cache on error (graceful degradation)
    }
  }

  private getCachedValue(key: string, fallback: number): number {
    const cached = this.configCache.get(key);
    if (cached !== undefined) {
      const parsed = parseFloat(cached);
      if (!isNaN(parsed)) {
        return parsed;
      }
    }
    return fallback;
  }

  async getDeliveryBaseFee(): Promise<number> {
    return this.getCachedValue('delivery_base_fee', env.DELIVERY_BASE_FEE);
  }

  async getDeliveryRatePerKm(): Promise<number> {
    return this.getCachedValue('delivery_rate_per_km', env.DELIVERY_RATE_PER_KM);
  }

  async getRiderSearchRadius(): Promise<number> {
    return this.getCachedValue('rider_search_radius_km', env.RIDER_SEARCH_RADIUS_KM);
  }

  async getRiderTimeoutSeconds(): Promise<number> {
    return this.getCachedValue('rider_timeout_seconds', env.RIDER_TIMEOUT_SECONDS);
  }

  async getDispatchMaxDurationMinutes(): Promise<number> {
    return this.getCachedValue('dispatch_max_duration_minutes', env.DISPATCH_MAX_DURATION_MINUTES);
  }

  async getOrderAcceptanceTimeoutSeconds(): Promise<number> {
    return this.getCachedValue('order_acceptance_timeout_seconds', 180);
  }
}

export const configService = ConfigService.getInstance();
