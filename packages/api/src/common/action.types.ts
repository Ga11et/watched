export type ActionResult<
  SuccessDetails = readonly [],
  ErrorDetails = SuccessDetails,
  SkipDetails = ErrorDetails,
> =
  | {
      readonly status: 'success';
      readonly details: SuccessDetails;
      readonly message: string;
    }
  | {
      readonly status: 'error';
      readonly details: ErrorDetails;
      readonly message: string;
    }
  | {
      readonly status: 'skip';
      readonly details: SkipDetails;
      readonly message: string;
    };
