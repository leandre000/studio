import { Module, type INestApplication, type Type } from '@nestjs/common';
import { DiscoveryModule, NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { waitUntil } from '@vercel/functions';
import type { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import type { Logger } from 'pino';
import { AiController } from './ai/ai.controller.ts';
import { AiGateway, DisabledAdapter } from './ai/gateway.ts';
import { AuditLogController } from './audit-log/audit-log.controller.ts';
import { AuditLogService } from './audit-log/audit-log.service.ts';
import { BuilderController } from './builder/builder.controller.ts';
import { BuilderService } from './builder/builder.service.ts';
import { CohortsController } from './cohorts/cohorts.controller.ts';
import { CohortsService } from './cohorts/cohorts.service.ts';
import type { Config } from './config.ts';
import { CoursesController } from './courses/courses.controller.ts';
import { CoursesService } from './courses/courses.service.ts';
import { EmailSender } from './email/sender.ts';
import { emailServiceFrom } from './email/services.ts';
import { Database } from './database.ts';
import { FileChecker } from './evidence/checker.ts';
import { evidenceQueue } from './evidence/evidence-queue.ts';
import { EvidenceController } from './evidence/evidence.controller.ts';
import { EvidenceService } from './evidence/evidence.service.ts';
import { MalwareScanner } from './evidence/scanner.ts';
import { storageFrom } from './evidence/storage.ts';
import { Uploads } from './evidence/uploads.ts';
import { EndpointGuard, type CallerReader } from './endpoint.guard.ts';
import { fetchAllowed } from './egress.ts';
import { AuthController } from './identity/auth.controller.ts';
import { IdentityService } from './identity/identity.service.ts';
import { leakCheck } from './identity/passwords.ts';
import { MfaController } from './identity/mfa.controller.ts';
import { MfaService } from './identity/mfa.service.ts';
import { PeopleService } from './identity/people.service.ts';
import { ProfileController } from './identity/profile.controller.ts';
import { UsersController } from './identity/users.controller.ts';
import { HomeController } from './home/home.controller.ts';
import { HomeService } from './home/home.service.ts';
import { PulseController } from './home/pulse.controller.ts';
import { PulseService } from './home/pulse.service.ts';
import { HealthController } from './health.controller.ts';
import { AnalyticsService } from './insight/analytics.service.ts';
import { InsightController } from './insight/insight.controller.ts';
import { StudentsService } from './insight/students.service.ts';
import { AuthoringService } from './learning/authoring.service.ts';
import { LearningController } from './learning/learning.controller.ts';
import { LearningService } from './learning/learning.service.ts';
import { HostController } from './live/host.controller.ts';
import { HostService } from './live/host.service.ts';
import { LiveController } from './live/live.controller.ts';
import { LiveService } from './live/live.service.ts';
import { ProjectionController } from './live/projection.controller.ts';
import { ProjectionService } from './live/projection.service.ts';
import { NotificationsController } from './notifications/notifications.controller.ts';
import { NotificationsService } from './notifications/notifications.service.ts';
import { buildOpenApi, listEndpoints } from './openapi.ts';
import { OpenApiController } from './openapi.controller.ts';
import { FileRemover } from './privacy/file-remover.ts';
import { PrivacyController } from './privacy/privacy.controller.ts';
import { PrivacyService } from './privacy/privacy.service.ts';
import { ProblemFilter } from './problem.filter.ts';
import { RateLimits } from './rate-limits.ts';
import { requestContext } from './request-context.ts';
import { ImpactService } from './publishing/impact.service.ts';
import { PapersController } from './publishing/papers.controller.ts';
import { PapersService } from './publishing/papers.service.ts';
import { PortfolioService } from './publishing/portfolio.service.ts';
import { PublicController } from './publishing/public.controller.ts';
import { PublicService } from './publishing/public.service.ts';
import { PaperRenderer } from './publishing/renderer.ts';
import { ReportsController } from './publishing/reports.controller.ts';
import { ReportsService } from './publishing/reports.service.ts';
import { ResourcesController } from './resources/resources.controller.ts';
import { resourceQueue } from './resources/resource-queue.ts';
import { ResourcesService } from './resources/resources.service.ts';
import { FeedbackController } from './review/feedback.controller.ts';
import { FeedbackService } from './review/feedback.service.ts';
import { ReviewClock } from './review/clock.ts';
import { PeersController } from './review/peers.controller.ts';
import { PeersService } from './review/peers.service.ts';
import { ReviewController } from './review/review.controller.ts';
import { ReviewService } from './review/review.service.ts';
import { SecretBox } from './secret-box.ts';
import { SettingsController } from './settings/settings.controller.ts';
import { SettingsService } from './settings/settings.service.ts';
import { API_DOCUMENT, CONFIG } from './tokens.ts';
import { CommentsController } from './workbook/comments.controller.ts';
import { CommentsService } from './workbook/comments.service.ts';
import { SourcesController } from './workbook/sources.controller.ts';
import { SourcesService } from './workbook/sources.service.ts';
import { WorkbookController } from './workbook/workbook.controller.ts';
import { WorkbookService } from './workbook/workbook.service.ts';

@Module({})
class AppModule {}

export interface AppParts {
  config: Config;
  logger: Logger;
  /** Finds out who is asking, for tests that do not sign in. */
  readCaller?: CallerReader;
  /** Reaches other hosts, for tests that must not. */
  fetcher?: typeof fetchAllowed;
  /** Extra controllers, for tests. */
  controllers?: Type[];
}

const BODY_LIMIT = '256kb';

export async function createApp({
  config,
  logger,
  readCaller,
  fetcher = fetchAllowed,
  controllers = [],
}: AppParts): Promise<INestApplication> {
  const database = new Database(config.DATABASE_URL, config.DATABASE_POOL_MAX, logger);
  const box = new SecretBox(config.ENCRYPTION_KEYS);
  const identity = new IdentityService({
    database,
    box,
    isLeaked: leakCheck(logger, fetcher),
    appOrigin: config.APP_ORIGIN,
  });
  const people = new PeopleService({ database, box, appOrigin: config.APP_ORIGIN });
  const sender = new EmailSender({
    database,
    box,
    logger,
    service: emailServiceFrom(config, fetcher),
    appOrigin: config.APP_ORIGIN,
  });
  const courses = new CoursesService(database);
  const storage = storageFrom(config, fetcher);
  const scanner = config.CLAMAV_HOST ? new MalwareScanner(config.CLAMAV_HOST) : undefined;
  const checker = new FileChecker({
    queues: [evidenceQueue(database), resourceQueue(database)],
    logger,
    storage,
    scanner,
  });
  const remover = new FileRemover({ database, storage, logger });
  const uploads = new Uploads({
    storage,
    scanner,
    testDataOnly: config.TEST_DATA_ONLY,
    safeFilesOnly: config.SAFE_FILES_ONLY,
    checkFiles: () => {
      checker.wake();
    },
  });
  const evidence = new EvidenceService(database, uploads);
  const review = { database, box, evidence, appOrigin: config.APP_ORIGIN };
  const workbooks = new WorkbookService(review);
  const live = { database, enabled: config.LIVE_ENABLED };
  const clock = new ReviewClock({
    database,
    box,
    logger,
    appOrigin: config.APP_ORIGIN,
    sendEmail: () => {
      sender.wake();
    },
  });
  const publishing = {
    database,
    box,
    uploads,
    appOrigin: config.APP_ORIGIN,
    render: () => {
      renderer.wake();
    },
  };
  const renderer = new PaperRenderer({
    ...publishing,
    logger,
    sendEmail: () => {
      sender.wake();
    },
    removeFiles: () => {
      remover.wake();
    },
  });
  let document: object | undefined;

  const app = await NestFactory.create<NestExpressApplication>(
    {
      module: AppModule,
      imports: [DiscoveryModule],
      controllers: [
        HealthController,
        OpenApiController,
        AiController,
        AuthController,
        MfaController,
        ProfileController,
        UsersController,
        PrivacyController,
        CohortsController,
        AuditLogController,
        SettingsController,
        CoursesController,
        BuilderController,
        WorkbookController,
        CommentsController,
        SourcesController,
        EvidenceController,
        ResourcesController,
        LearningController,
        ReviewController,
        FeedbackController,
        PeersController,
        HostController,
        LiveController,
        ProjectionController,
        PapersController,
        PublicController,
        ReportsController,
        NotificationsController,
        HomeController,
        PulseController,
        InsightController,
        ...controllers,
      ],
      providers: [
        { provide: CONFIG, useValue: config },
        { provide: Database, useValue: database },
        { provide: IdentityService, useValue: identity },
        {
          provide: MfaService,
          useValue: new MfaService({ database, box, name: config.AUTHENTICATOR_NAME }),
        },
        { provide: PeopleService, useValue: people },
        {
          provide: PrivacyService,
          useValue: new PrivacyService({
            database,
            storage,
            removeFiles: () => {
              remover.wake();
            },
            renderPapers: () => {
              renderer.wake();
            },
          }),
        },
        { provide: CohortsService, useValue: new CohortsService(database) },
        { provide: AuditLogService, useValue: new AuditLogService(database) },
        { provide: SettingsService, useValue: new SettingsService(database) },
        { provide: CoursesService, useValue: courses },
        { provide: BuilderService, useValue: new BuilderService(database) },
        { provide: HomeService, useValue: new HomeService(database, courses) },
        { provide: PulseService, useValue: new PulseService(database) },
        { provide: StudentsService, useValue: new StudentsService(database) },
        { provide: AnalyticsService, useValue: new AnalyticsService(database) },
        { provide: EvidenceService, useValue: evidence },
        { provide: ReviewService, useValue: new ReviewService(review) },
        { provide: FeedbackService, useValue: new FeedbackService(review) },
        { provide: PeersService, useValue: new PeersService(review) },
        { provide: ResourcesService, useValue: new ResourcesService(database, uploads) },
        { provide: LearningService, useValue: new LearningService(database) },
        { provide: AuthoringService, useValue: new AuthoringService(database, uploads) },
        { provide: PapersService, useValue: new PapersService(publishing) },
        { provide: PortfolioService, useValue: new PortfolioService(publishing) },
        { provide: PublicService, useValue: new PublicService(publishing) },
        { provide: ReportsService, useValue: new ReportsService(database, uploads) },
        { provide: ImpactService, useValue: new ImpactService(publishing) },
        { provide: NotificationsService, useValue: new NotificationsService(database) },
        { provide: SourcesService, useValue: new SourcesService(database) },
        { provide: CommentsService, useValue: new CommentsService(review) },
        { provide: WorkbookService, useValue: workbooks },
        { provide: HostService, useValue: new HostService(live) },
        { provide: LiveService, useValue: new LiveService(live, workbooks) },
        { provide: ProjectionService, useValue: new ProjectionService(live, uploads) },
        { provide: AiGateway, useValue: new AiGateway(database, new DisabledAdapter()) },
        {
          provide: API_DOCUMENT,
          useValue: () => (document ??= buildOpenApi(listEndpoints(app))),
        },
      ],
    },
    // eslint-disable-next-line @typescript-eslint/no-unsafe-class-instance-assignment -- Nest documents a plain object here
    { logger: false, bodyParser: false, abortOnError: false },
  );

  app.set('trust proxy', config.TRUSTED_PROXIES);
  app.set('query parser', 'simple');
  app.disable('x-powered-by');
  app.use(requestContext(logger));
  app.use((request: Request, response: Response, next: NextFunction) => {
    // The host may stop the process after an answer, unless it knows there is more to do.
    const finished = new Promise<void>((resolve) => {
      response.once('close', () => {
        // Only a change can queue an email.
        if (request.method !== 'GET') sender.wake();
        // Any request will do, such as the hourly one in vercel.json.
        clock.wakeSometimes();
        resolve(
          clock
            .idle()
            .then(() => renderer.idle())
            .then(() => Promise.all([sender.idle(), checker.idle(), remover.idle()]))
            .then(() => undefined),
        );
      });
    });
    waitUntil(finished);
    next();
  });
  app.use(
    helmet({
      // The API returns data, never pages, so a browser may load nothing from it.
      contentSecurityPolicy: {
        useDefaults: false,
        directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] },
      },
      frameguard: { action: 'deny' },
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
      strictTransportSecurity: { maxAge: 63_072_000, includeSubDomains: true, preload: true },
    }),
  );
  app.use(
    (
      _request: unknown,
      response: { setHeader: (k: string, v: string) => void },
      next: () => void,
    ) => {
      // Answers can hold personal work, so nothing between here and the browser keeps a copy.
      response.setHeader('Cache-Control', 'no-store');
      next();
    },
  );
  app.useBodyParser('json', { limit: BODY_LIMIT });
  app.useGlobalFilters(new ProblemFilter(logger));
  app.useGlobalGuards(
    new EndpointGuard(readCaller ?? identity.readCaller, new RateLimits(), [
      config.APP_ORIGIN,
      ...config.OTHER_ORIGINS,
    ]),
  );
  app.enableShutdownHooks();
  app
    .getHttpServer()
    .once(
      'close',
      () =>
        void Promise.all([sender.stop(), checker.stop(), remover.stop(), renderer.stop()]).then(
          () => database.close(),
        ),
    );

  await app.init();
  const { FIRST_ADMIN_EMAIL: email, FIRST_ADMIN_NAME: fullName } = config;
  if (email) {
    await people.ensureFirstAdmin({ email, fullName }).catch((error: unknown) => {
      logger.error({ err: error }, 'could not invite the first administrator');
    });
  }
  sender.wake();
  checker.wake();
  remover.wake();
  renderer.wake();
  listEndpoints(app);
  return app;
}
