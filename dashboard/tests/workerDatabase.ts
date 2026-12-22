// Runs before each test file. Workers run at the same time, so each has its own copy, see globalSetup.
process.env.DATABASE_URL += `_${process.env.VITEST_POOL_ID}`
