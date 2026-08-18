window.BRIGADE_CONFIG = {
  // IMPORTANT : pour que plusieurs personnes voient les mêmes rapports,
  // renseignez ici l'URL de la fonction Supabase Edge "archive-api".
  // Exemple : https://VOTRE-PROJET.supabase.co/functions/v1/archive-api
  apiUrl: "https://xjngicpbcyryjqdcttys.supabase.co/functions/v1/archive-api",

  // Utilisés uniquement pour tester le site sans Supabase.
  // Ce mode utilise localStorage et N'EST PAS partagé entre plusieurs appareils/utilisateurs.
  localModePasswords: {
    member: "science",
    responsable: "responsable"
  },

  localStorageKey: "yufu_brigade_scientifique_archives_v1",
  refreshIntervalMs: 2500
};
