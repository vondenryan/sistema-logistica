package logistics;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import contracts.v1.ContractException;
import contracts.v1.CurrentActorPort;
import logistics.fakes.FakeCurrentActorPort;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;

class CurrentActorProfileTest {
  private final ApplicationContextRunner runner =
      new ApplicationContextRunner()
          .withUserConfiguration(FakeCurrentActorPort.class, UnauthenticatedCurrentActorPort.class);

  @Test
  void fakeIsAvailableOnlyInStandaloneDevelopmentAndTest() {
    for (String profile : new String[] {"dev", "test"}) {
      runner.withPropertyValues("spring.profiles.active=" + profile)
          .run(context -> assertThat(context.getBean(CurrentActorPort.class))
              .isInstanceOf(FakeCurrentActorPort.class));
    }
  }

  @Test
  void standaloneWithoutFakeFailsClosed() {
    for (String profile : new String[] {"default", "prod"}) {
      runner.withPropertyValues("spring.profiles.active=" + profile)
          .run(context -> {
            assertThat(context).doesNotHaveBean(FakeCurrentActorPort.class);
            assertThatThrownBy(() -> context.getBean(CurrentActorPort.class).requireActor())
                .isInstanceOf(ContractException.class)
                .satisfies(error -> assertThat(((ContractException) error).code())
                    .isEqualTo("UNAUTHENTICATED"));
          });
    }
  }

  @Test
  void integrationNeverRegistersStandaloneActorsEvenWithDevOrTest() {
    for (String profiles : new String[] {"integration", "integration,dev", "integration,test"}) {
      runner.withPropertyValues("spring.profiles.active=" + profiles)
          .run(context -> assertThat(context).doesNotHaveBean(CurrentActorPort.class));
    }
  }
}
