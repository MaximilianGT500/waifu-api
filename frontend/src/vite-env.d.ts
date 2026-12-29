/// <reference types="vite/client" />

interface Window {
  env: {
    VITE_API_URL: string;
    VITE_DISCORD_CLIENT_ID: string;
    VITE_DISCORD_REDIRECT_URI: string;
    VITE_APP_TITLE?: string;
    VITE_DOCS_URL?: string;
    VITE_CONTACT_EMAIL?: string;
    VITE_DISCORD_SERVER_URL?: string;
    VITE_STATUS_URL?: string;
    VITE_GITHUB_URL?: string;
    VITE_TOS_URL?: string;
    VITE_IMG_TRANSFORM_ENABLED?: string;
    VITE_IMG_TRANSFORM_PATH?: string;
    VITE_IMG_WIDTH_PARAM?: string;
    VITE_IMG_CARD_WIDTH?: string;
    VITE_IMG_PREVIEW_WIDTH?: string;
    VITE_APP_VERSION?: string;
    VITE_CDN_ORIGIN?: string;
    VITE_CDN_BASE_URL?: string;
    VITE_CDN_PRIMARY_LABEL?: string;
    VITE_CDN_ENDPOINTS?: string;
    VITE_CDN_OPTIONS?: string;
    VITE_CARDS_ENABLED?: string;
  }
}

interface ImportMetaEnv {
  readonly VITE_API_URL: string
  readonly VITE_DISCORD_CLIENT_ID: string
  readonly VITE_DISCORD_REDIRECT_URI: string
  readonly VITE_APP_TITLE?: string
  readonly VITE_DOCS_URL?: string
  readonly VITE_CONTACT_EMAIL?: string
  readonly VITE_DISCORD_SERVER_URL?: string
  readonly VITE_STATUS_URL?: string
  readonly VITE_GITHUB_URL?: string
  readonly VITE_TOS_URL?: string
  readonly VITE_IMG_TRANSFORM_ENABLED?: string
  readonly VITE_IMG_TRANSFORM_PATH?: string
  readonly VITE_IMG_WIDTH_PARAM?: string
  readonly VITE_IMG_CARD_WIDTH?: string
  readonly VITE_IMG_PREVIEW_WIDTH?: string
  readonly VITE_APP_VERSION?: string
  readonly VITE_CDN_ORIGIN?: string
  readonly VITE_CDN_BASE_URL?: string
  readonly VITE_CDN_PRIMARY_LABEL?: string
  readonly VITE_CDN_ENDPOINTS?: string
  readonly VITE_CDN_OPTIONS?: string
  readonly VITE_CARDS_ENABLED?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}

declare const APP_VERSION: string
