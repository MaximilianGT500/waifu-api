import React, { useMemo } from "react";
import ApiItem from "@theme-original/ApiItem";
import useDocusaurusContext from "@docusaurus/useDocusaurusContext";
import { gzip, ungzip } from "pako";

const decode = (value: string) =>
  JSON.parse(new TextDecoder().decode(ungzip(Uint8Array.from(atob(value), (char) => char.charCodeAt(0)))));

const encode = (value: unknown) => {
  const bytes = gzip(new TextEncoder().encode(JSON.stringify(value)), { level: 0 });
  let text = "";
  for (let i = 0; i < bytes.length; i += 8192) {
    text += String.fromCharCode(...bytes.subarray(i, i + 8192));
  }
  return btoa(text);
};

export default function ApiItemWrapper(props) {
  const { siteConfig } = useDocusaurusContext();
  const url = siteConfig.customFields?.apiBaseUrl as string;
  const Content = props.content;

  const content = useMemo(() => {
    const api = Content.frontMatter.api;
    if (!api) return Content;
    const Page = (pageProps) => <Content {...pageProps} />;
    return Object.assign(Page, Content, {
      frontMatter: { ...Content.frontMatter, api: encode({ ...decode(api), servers: [{ url }] }) },
    });
  }, [Content, url]);

  return <ApiItem {...props} content={content} />;
}
