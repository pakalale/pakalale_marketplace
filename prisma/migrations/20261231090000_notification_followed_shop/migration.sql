-- "New follower" alerts for shops. The type was already in schema.prisma, so without this every one failed to save.
ALTER TYPE "notification_type" ADD VALUE IF NOT EXISTS 'followed_shop';
