import { app } from './app.js';
import { config } from './config.js';
import { retryUnsentPurchases } from './services/metaCapi.js';

app.listen(config.port, () => {
  console.log(`Server listening on port ${config.port}`);
});

// Purchases Meta refused (an outage, a token added late) are retried here, so
// no sale is lost even when UddoktaPay does not resend its webhook.
setInterval(retryUnsentPurchases, 10 * 60 * 1000).unref();
