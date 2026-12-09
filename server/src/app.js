import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import mongoSanitize from 'express-mongo-sanitize';
import { env } from './config/env.js';
import routes from './routes/index.js';
import { errorHandler, notFound } from './middlewares/errorHandler.js';

const app = express();

// Behind Render/Railway proxies the real client IP is in a header, needed for rate limiting.
if (env.nodeEnv === 'production') app.set('trust proxy', 1);

app.use(helmet());
app.use(cors({ origin: env.clientUrl }));
app.use(express.json({ limit: '100kb' }));
app.use(mongoSanitize()); // strips $ and . operators from input to block NoSQL injection

app.use('/api/v1', routes);
app.use(notFound);
app.use(errorHandler);

export default app;
