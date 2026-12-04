package logistics;

import contracts.v1.ActorContext;
import contracts.v1.ContractException;
import contracts.v1.CurrentActorPort;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;

@Component
@Profile("(prod | (!dev & !test)) & !integration")
public class UnauthenticatedCurrentActorPort implements CurrentActorPort {
  @Override
  public ActorContext requireActor() {
    throw new ContractException("UNAUTHENTICATED");
  }
}
