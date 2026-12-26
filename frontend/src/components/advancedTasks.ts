export const goals = ['Work', 'Travel', 'Leisure', 'Conversation'] as const;
export type Goal = (typeof goals)[number];
export interface Task {
  goal: Goal;
  level: 'B2' | 'C1' | 'C2';
  title: string;
  lesson: string;
  focus: string;
  prompt: string;
  intent: string;
  form: string;
  example: string;
  check: string;
  transfer: string;
  later: string;
}

export const advancedTasks: Task[] = [
  {
    goal: 'Work',
    level: 'B2',
    title: 'Interview practice',
    lesson: 'past-modals',
    focus: 'Past modals',
    prompt:
      'In an interview, describe a project that went wrong. What could you have done differently and why?',
    intent: 'Name an option you had at the time and take responsibility for the outcome.',
    form: 'I could have + past participle. This might have + past participle.',
    example:
      'I could have checked the figures with the client. That might have saved us a week of revisions.',
    check: 'Did you name a specific action and its likely effect without blaming anyone?',
    transfer:
      'You missed a train. Explain to your travelling companion which choice could have changed the outcome.',
    later:
      'A dinner party ran over budget. Tell a friend what other option you had and how it might have helped.',
  },
  {
    goal: 'Work',
    level: 'C1',
    title: 'Report a shift',
    lesson: 'reporting-time',
    focus: 'Time in passive reports',
    prompt:
      'An unconfirmed report says the supplier moved its factory last year and is hiring now. Brief your team in one sentence.',
    intent: 'Distance yourself from the claim and keep the two time frames distinct.',
    form: 'is said to have + past participle … and to be + -ing',
    example: 'The supplier is said to have relocated last year and to be recruiting locally now.',
    check:
      'Can a colleague identify the past event and the continuing activity? Is the source’s uncertainty clear?',
    transfer:
      'A venue reportedly changed owners in June and is cutting prices now. Summarise the rumour for a friend.',
    later:
      'The press claims a chef sold her restaurant last winter and is writing a book. Pass on both claims cautiously.',
  },
  {
    goal: 'Work',
    level: 'C2',
    title: 'Qualify a claim',
    lesson: 'degree-qualification',
    focus: 'Degree and doubt',
    prompt:
      'A director claims that a new process cut waiting times. The figures are almost unchanged. Allow for a tiny improvement without endorsing the claim.',
    intent: 'Qualify the size of the effect, then question whether any change occurred.',
    form: 'has + past participle + very little, if at all',
    example: 'Waiting times have fallen only marginally, if at all, since the change.',
    check: 'Does your wording leave room for zero change while staying tactful and precise?',
    transfer:
      'A hotel claims it has reduced road noise. You can barely tell the difference. Write a measured review.',
    later:
      'The new route was meant to shorten journeys. You have seen little evidence of a saving. Summarise the effect for commuters.',
  },
  {
    goal: 'Travel',
    level: 'B2',
    title: 'An unnecessary expense',
    lesson: 'past-necessity',
    focus: 'Past necessity',
    prompt:
      'You paid for a taxi before discovering the airport ran a free shuttle. Explain the wasted expense to a friend.',
    intent: 'Make it clear that you actually paid, even though there was a free option.',
    form: 'needn’t have + past participle',
    example: 'I needn’t have paid for a taxi. The airport shuttle was free.',
    check: 'Is it clear that you spent the money and only discovered the alternative afterwards?',
    transfer:
      'You printed a boarding pass and found that the airline accepts digital copies. Tell another traveller.',
    later: 'You packed towels and found fresh ones in the cabin. Describe your unnecessary effort.',
  },
  {
    goal: 'Travel',
    level: 'C1',
    title: 'A narrow escape',
    lesson: 'rapid-sequence',
    focus: 'Inversion and sequence',
    prompt:
      'You stepped into the last carriage and the doors shut almost simultaneously. Open your travel story with that moment.',
    intent: 'Emphasise how little time separated the two events.',
    form: 'Hardly had + subject + past participle … when …',
    example: 'Hardly had I stepped aboard when the doors slid shut behind me.',
    check:
      'Can the reader reconstruct the order? Is the auxiliary before the subject and the connector correct?',
    transfer: 'The rain began just after the tent went up. Make the timing the punchline of a postcard.',
    later:
      'The ferry had just left the harbour when the fog lifted. Write the opening line of a travel article.',
  },
  {
    goal: 'Travel',
    level: 'C2',
    title: 'Keep plans open',
    lesson: 'remote-concession',
    focus: 'Hypothetical concession',
    prompt:
      'A rail strike is confirmed. A ferry cancellation is only a possibility. Reassure your group that the trip will go ahead in either case.',
    intent: 'Separate the obstacle you know about from the one that might arise.',
    form: 'Even though + established fact … even if + open possibility …',
    example:
      'Even though the trains are out of action, we can still go by coach even if the ferry is cancelled.',
    check:
      'Is the distinction between fact and speculation clear? Does your reassurance include a credible fallback?',
    transfer: 'The museum is shut and it may rain. Explain why your day in the city is still worth taking.',
    later:
      'The direct flight is sold out and a connection may be delayed. Defend your plan to arrive in time.',
  },
  {
    goal: 'Leisure',
    level: 'B2',
    title: 'A turning point',
    lesson: 'mixed-conditionals',
    focus: 'Mixed conditionals',
    prompt:
      'Describe how discovering a hobby years ago changed your life today. Imagine you had missed that opportunity.',
    intent: 'Connect an unreal past to a present consequence.',
    form: 'If I hadn’t + past participle … I wouldn’t + verb … now.',
    example: 'If I hadn’t picked up a second-hand guitar, I wouldn’t play in a band today.',
    check: 'Do the two clauses refer to different times? Is the connection convincing?',
    transfer: 'Imagine you never entered a local race. How would your weekends look now?',
    later:
      'You met your closest friend at a concert. Explain what your life would be like if you had stayed home.',
  },
  {
    goal: 'Leisure',
    level: 'C1',
    title: 'Anticipate a risk',
    lesson: 'prevention',
    focus: 'Prevent, avoid and risk',
    prompt:
      'A hiking group is considering a late start. Describe one danger and a practical way to prevent it.',
    intent: 'Name the unwanted outcome and explain how a specific action keeps it from happening.',
    form: 'risk + -ing … prevent + someone + from + -ing',
    example:
      'We risk losing the trail after dusk. An early start would prevent us from having to navigate in the dark.',
    check: 'Is the warning proportionate? Have you identified who faces the risk and how they can reduce it?',
    transfer: 'Warn a photographer about condensation on a cold lens and suggest a precaution.',
    later: 'A friend plans to run in the midday heat. Explain a likely risk and propose a safer arrangement.',
  },
  {
    goal: 'Leisure',
    level: 'C2',
    title: 'Reframe a review',
    lesson: 'reframing',
    focus: 'Parallel phrasing',
    prompt:
      'A critic calls a film slow. You think its long pauses build suspense. Recast the criticism in one line.',
    intent: 'Replace the initial description with a more accurate interpretation.',
    form: 'not so much + adjective + as + adjective',
    example:
      'The film is not so much slow as deliberately unsettling, each pause leaving us to imagine the worst.',
    check: 'Are both descriptions grammatically parallel? Does a concrete detail justify the second reading?',
    transfer: 'A reader calls a novel confusing. Explain how the shifts of perspective reward attention.',
    later:
      'A sparse exhibition has been called empty. Offer a more nuanced description and support it with one detail.',
  },
  {
    goal: 'Conversation',
    level: 'B2',
    title: 'Find common ground',
    lesson: 'concession',
    focus: 'Concession and contrast',
    prompt: 'Your friend wants to drive. Acknowledge the convenience and argue for taking the train.',
    intent: 'Give a fair hearing to one benefit before making your recommendation.',
    form: 'Although + clause … / Despite + noun phrase …',
    example: 'Although driving would be quicker, the train would give us both a chance to rest.',
    check:
      'Is your friend’s preference fairly represented? Does your suggestion sound natural in conversation?',
    transfer: 'Your neighbour wants a busy street party. Recognise its appeal and suggest a quieter event.',
    later:
      'A friend wants to buy concert tickets immediately. Accept one advantage and give a reason to wait.',
  },
  {
    goal: 'Conversation',
    level: 'C1',
    title: 'Disagree gracefully',
    lesson: 'concession-fronting',
    focus: 'Fronted concession',
    prompt:
      'You admire a friend’s ambition but doubt their timetable. Raise the concern without dismissing the plan.',
    intent: 'Bring the positive judgement forward, then state the reservation.',
    form: 'Much as I + verb … / Adjective + though + subject + verb …',
    example: 'Much as I admire your ambition, I wonder whether a week gives you enough time.',
    check: 'Does the concession sound sincere? Is your reservation specific enough to act on?',
    transfer: 'Praise a proposal to share a flat and explain one reservation about the location.',
    later:
      'You value a friend’s advice but cannot follow it this time. Acknowledge its appeal before declining.',
  },
  {
    goal: 'Conversation',
    level: 'C2',
    title: 'Set a boundary',
    lesson: 'scalar-addition',
    focus: 'Scalar contrast',
    prompt:
      'Someone asks you to organise a reunion. You barely have time to attend. Decline without sounding hostile.',
    intent: 'Establish a small commitment you can barely meet, then name the greater demand.',
    form: 'I can barely + verb …, let alone + parallel verb phrase.',
    example:
      'I can barely make it to dinner, let alone organise the whole weekend. Could I help with the invitations instead?',
    check: 'Does the second demand clearly exceed the first? Does your tone leave room for goodwill?',
    transfer: 'You have little room for a suitcase, and a visitor asks to store a bicycle. Respond politely.',
    later:
      'A colleague asks you to chair a debate when you have barely had time to read the agenda. Decline graciously.',
  },
];
