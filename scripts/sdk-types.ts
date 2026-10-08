import type {
  Params,
  Result,
  OperationId,
  components,
  paths,
  operations,
} from '@arcpanel/sdk';
export type Inputs = { [I in OperationId]: Params<I> };
export type Results = { [I in OperationId]: Result<I> };
export type ErrorCodes = components['schemas']['ErrorCode'];
export type WireOperations = {
  [I in OperationId]: paths[(typeof operations)[I]['path']][Lowercase<
    (typeof operations)[I]['method']
  >];
};
