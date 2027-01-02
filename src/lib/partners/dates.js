/** "3 de enero de 2027", in the time of the store no matter where the server is. */
export const formatPostDate = (value) =>
  new Date(value).toLocaleDateString('es-MX', { dateStyle: 'long', timeZone: 'America/Mexico_City' });
