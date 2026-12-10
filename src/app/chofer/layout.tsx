export default function DriverLayout({ children }: LayoutProps<"/chofer">) {
  return <div className="bg-surface flex min-h-dvh flex-1 flex-col">{children}</div>;
}
