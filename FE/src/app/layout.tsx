import '@fontsource/be-vietnam-pro/400.css';
import '@fontsource/be-vietnam-pro/500.css';
import '@fontsource/be-vietnam-pro/600.css';
import '@fontsource/be-vietnam-pro/700.css';
import '@fontsource/lora/600.css';
import './globals.css';
export const metadata = {
  title: 'ChunKai · Lớp học tiếng Trung',
  description: 'Lịch học, tài liệu, bài tập và kiểm tra tiếng Trung.',
};
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi">
      <body>{children}</body>
    </html>
  );
}
