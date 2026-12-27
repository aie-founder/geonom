export const environment = {
    newsApiUrl: 'https://newsapi.org/v2/',
    newsApiKey: process.env.VUE_APP_NEWS_API_KEY || '',
    ratesApiUrl: 'https://api.exchangeratesapi.io/latest?',
    weatherApiKey: `&appid=${process.env.VUE_APP_WEATHER_API_KEY || ''}`,
    weatherApiUrl: 'https://api.openweathermap.org/data/2.5/weather?',
    googleApiKey: process.env.VUE_APP_GOOGLE_MAPS_API_KEY || '',
    googleApiUrl: 'api/place/autocomplete/json?',

    mapboxKey: process.env.VUE_APP_MAPBOX_KEY || '',
    mapboxUrl: 'https://api.mapbox.com/v4/mapbox.mapbox-streets-v8/1/0/0.mvt?access_token=',
}