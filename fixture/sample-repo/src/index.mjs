// TODO: replace demo greeting with i18n
export const greet = (name) => `hello ${name} from ${process.env.APP_NAME ?? "sample"}`;
export const apiKeyPresent = () => Boolean(process.env.SAMPLE_API_KEY);
