/** Page où revenir après connexion. Seulement une page de FutsalHub : « //autre-site.com » est refusé. */
export function pageDeRetour(redirect: string | null): string {
  if (!redirect) return '/webapp';
  const page = redirect.startsWith('/') ? redirect : `/${redirect}`;
  return /^\/(?![/\\])[^\u0000-\u001f]*$/.test(page) ? page : '/webapp';
}
