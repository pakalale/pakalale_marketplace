-- Saved-product alerts (price drop, back in stock) get their own notification type.
ALTER TYPE "notification_type" ADD VALUE IF NOT EXISTS 'saved';
