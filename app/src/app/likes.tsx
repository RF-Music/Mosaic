import { Empty, H } from '@/components/bits';
import { Page } from '@/components/page';

// My likes and comments: as on the website, this page is still to come
export default function LikesScreen() {
  return (
    <Page>
      <H>My likes and comments</H>
      <Empty>Reviews you like or comment on will show up here.</Empty>
    </Page>
  );
}
