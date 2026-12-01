import { isDevelopment } from "@/lib/db/development";
import { imageKitConfigured } from "@/lib/media/imagekit";
import { readProfileImage } from "@/lib/media/profile-images";
import ProfileClient from "./profile-client";

export const dynamic = "force-dynamic";

export default async function ProfilePage() {
  const photo = await readProfileImage().catch(() => null);
  return <ProfileClient photo={photo} uploadsEnabled={isDevelopment() && imageKitConfigured()} />;
}
