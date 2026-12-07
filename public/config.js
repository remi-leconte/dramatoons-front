window.APP_CONFIG = {
  // Même nom d'hôte que le site (port indifférent) : sinon le navigateur n'envoie pas le cookie de session à l'API
  apiUrl: `${window.location.protocol}//${window.location.hostname}:8081`,
  stagingAuth: '',
}
