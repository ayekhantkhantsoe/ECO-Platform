import { Module } from '@nestjs/common';

import { SupabaseStorageService } from './supabase-storage.service.js';

/** File storage for product photos (Supabase Storage). */
@Module({
  providers: [SupabaseStorageService],
  exports: [SupabaseStorageService],
})
export class StorageModule {}
