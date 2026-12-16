import { HelmetProvider, Helmet } from "react-helmet-async";

const PageMeta = ({
  title,
  description,
  showSuffix = false,
}: {
  title: string;
  description: string;
  showSuffix?: boolean;
}) => {
  const brand = showSuffix ? "Go Cinch Admin by TailAdmin" : "Go Cinch Admin";
  const brandedTitle = title.includes(brand)
    ? title
    : title.replace(
        /TailAdmin(?:\s*-\s*React\.js Admin Dashboard Template)?/gi,
        brand,
      );
  return (
    <Helmet>
      <title>{brandedTitle}</title>
      <meta name="description" content={description} />
    </Helmet>
  );
};

export const AppWrapper = ({ children }: { children: React.ReactNode }) => (
  <HelmetProvider>{children}</HelmetProvider>
);

export default PageMeta;
