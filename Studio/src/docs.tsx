import { legacyDocumentationUrl } from "./network/documentationUrl";

location.replace(new URL(legacyDocumentationUrl(location.hash), location.href));
