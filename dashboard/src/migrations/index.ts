import * as migration_20261222_100154_initial from './20261222_100154_initial';
import * as migration_20261222_111705_google from './20261222_111705_google';
import * as migration_20261222_113229_jobs from './20261222_113229_jobs';
import * as migration_20261222_113755_connection_dates from './20261222_113755_connection_dates';
import * as migration_20261222_121830_user_properties from './20261222_121830_user_properties';
import * as migration_20261222_122512_oauth from './20261222_122512_oauth';
import * as migration_20261222_124004_audit_log from './20261222_124004_audit_log';
import * as migration_20261222_131924_history from './20261222_131924_history';
import * as migration_20261222_132259_quota_minute from './20261222_132259_quota_minute';
import * as migration_20261222_142604_ga4_rows from './20261222_142604_ga4_rows';
import * as migration_20261222_144827_sync_runs from './20261222_144827_sync_runs';
import * as migration_20261222_145105_nightly from './20261222_145105_nightly';
import * as migration_20261222_145610_sync_asked_by from './20261222_145610_sync_asked_by';
import * as migration_20261223_071425_push_subscriptions from './20261223_071425_push_subscriptions';
import * as migration_20261224_105719_umami from './20261224_105719_umami';

export const migrations = [
  {
    up: migration_20261222_100154_initial.up,
    down: migration_20261222_100154_initial.down,
    name: '20261222_100154_initial',
  },
  {
    up: migration_20261222_111705_google.up,
    down: migration_20261222_111705_google.down,
    name: '20261222_111705_google',
  },
  {
    up: migration_20261222_113229_jobs.up,
    down: migration_20261222_113229_jobs.down,
    name: '20261222_113229_jobs',
  },
  {
    up: migration_20261222_113755_connection_dates.up,
    down: migration_20261222_113755_connection_dates.down,
    name: '20261222_113755_connection_dates',
  },
  {
    up: migration_20261222_121830_user_properties.up,
    down: migration_20261222_121830_user_properties.down,
    name: '20261222_121830_user_properties',
  },
  {
    up: migration_20261222_122512_oauth.up,
    down: migration_20261222_122512_oauth.down,
    name: '20261222_122512_oauth',
  },
  {
    up: migration_20261222_124004_audit_log.up,
    down: migration_20261222_124004_audit_log.down,
    name: '20261222_124004_audit_log',
  },
  {
    up: migration_20261222_131924_history.up,
    down: migration_20261222_131924_history.down,
    name: '20261222_131924_history',
  },
  {
    up: migration_20261222_132259_quota_minute.up,
    down: migration_20261222_132259_quota_minute.down,
    name: '20261222_132259_quota_minute',
  },
  {
    up: migration_20261222_142604_ga4_rows.up,
    down: migration_20261222_142604_ga4_rows.down,
    name: '20261222_142604_ga4_rows',
  },
  {
    up: migration_20261222_144827_sync_runs.up,
    down: migration_20261222_144827_sync_runs.down,
    name: '20261222_144827_sync_runs',
  },
  {
    up: migration_20261222_145105_nightly.up,
    down: migration_20261222_145105_nightly.down,
    name: '20261222_145105_nightly',
  },
  {
    up: migration_20261222_145610_sync_asked_by.up,
    down: migration_20261222_145610_sync_asked_by.down,
    name: '20261222_145610_sync_asked_by',
  },
  {
    up: migration_20261223_071425_push_subscriptions.up,
    down: migration_20261223_071425_push_subscriptions.down,
    name: '20261223_071425_push_subscriptions',
  },
  {
    up: migration_20261224_105719_umami.up,
    down: migration_20261224_105719_umami.down,
    name: '20261224_105719_umami'
  },
];
