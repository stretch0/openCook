import { phoneClockLink } from './cook-timers';

describe('phoneClockLink', () => {
  it("asks Android's clock for a timer of that length, named", () => {
    expect(phoneClockLink(600, 'Tomato soup, step 2')).toBe(
      'intent:#Intent;action=android.intent.action.SET_TIMER;' +
        'i.android.intent.extra.alarm.LENGTH=600;' +
        'S.android.intent.extra.alarm.MESSAGE=Tomato%20soup%2C%20step%202;' +
        'B.android.intent.extra.alarm.SKIP_UI=true;end',
    );
  });
});
