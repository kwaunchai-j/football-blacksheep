import { Image, type ImageProps } from 'react-native';

// รูปที่ต้องแนบ header (เช่น Bearer จาก api.imageSource) — native ส่ง header ให้เอง · เว็บดู AuthImage.web.tsx
export default function AuthImage(props: ImageProps) {
  return <Image {...props} />;
}
